import { Router } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { pool } from "@workspace/db";
import { rateLimit } from "express-rate-limit";
import { HeadObjectCommand, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET } from "../lib/r2";
import { validEmail, validMessage, mailReady, mailSender, testRecipient, liveDeliveryReady, sendContributorEmail } from "../lib/contributorMail";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();
const publication = "2549464";
const contributorPacks = [{"id":"RV-01-01","name":"Veronika Solianikova","series":"Pretty Awkward","role":"Photography","pages":[6,7,8,9],"creditPage":44},{"id":"RV-01-02","name":"Aymane Hamama","series":"Beauty in Ruins","role":"Photography","pages":[10,11,12,13],"creditPage":44},{"id":"RV-01-03","name":"Erika Fernández","series":"Melancolía","role":"Photography","pages":[14,15,16,17],"creditPage":44},{"id":"RV-01-04","name":"Steef Jansen","series":"The Body Remembers","role":"Photography & creative direction","pages":[18,19,20,21,42,43],"creditPage":44},{"id":"RV-01-05","name":"Nicole Oberhofer","series":"The Unseen Self","role":"Photography, concept & creative direction","pages":[22,23,24,25],"creditPage":44},{"id":"RV-01-06","name":"Mehrdad Mosaferi","series":"Invasion","role":"Photography","pages":[26,27,28,29],"creditPage":45},{"id":"RV-01-07","name":"Sergey Borisov","series":"Between the Raindrops","role":"Photography","pages":[30,31,32,33],"creditPage":45},{"id":"RV-01-08","name":"Marco Franco","series":"Unseen Power","role":"Photography","pages":[5,34,35,36,37],"creditPage":45},{"id":"RV-01-09","name":"Mia Conolly","series":"CHAMA","role":"Photography & direction","pages":[1,2,38,39,40,41,46,47],"creditPage":45},{"id":"RV-01-10","name":"Olga Kireytseva","series":"Between the Raindrops","role":"Model, stylist & shoot organizer","pages":[30,31,32,33],"creditPage":45}];
const key = () => process.env.PEECHO_MERCHANT_API_KEY;
const secret = () => process.env.PEECHO_SECRET_KEY;
const orderId = (value: unknown) => /^\d{1,18}$/.test(String(value ?? ""));
const clean = (v: unknown, max = 100) => typeof v === "string" ? v.slice(0, max) : "";
const throttled = rateLimit({ windowMs: 60000, limit: 45, legacyHeaders: false });

async function configuration() {
  const { rows } = await pool.query("SELECT enabled FROM print_settings WHERE id=1");
  return { enabled: rows[0]?.enabled === true };
}

// Fetch only from the documented Peecho production endpoint. Never log the key,
// response payload, addresses or order-reference strings; retain only issue data.
async function refreshOrder(id: string) {
  if (!key()) throw new Error("Not configured");
  const url = new URL("https://www.peecho.com/rest/v3/order/details");
  url.searchParams.set("merchantApiKey", key()!);
  url.searchParams.set("orderId", id);
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "error", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Order lookup failed");
  const data = await response.json();
  const items = Array.isArray(data.item_price_data) ? data.item_price_data : [data.item_price_data];
  const selected = items.filter((item: any) => item && String(item.publication_id) === publication);
  if (!selected.length || String(data.order_id) !== id) throw new Error("Order does not match publication");
  const copies = selected.reduce((sum: number, item: any) => sum + (Number.isSafeInteger(Number(item.quantity)) && Number(item.quantity) > 0 ? Number(item.quantity) : 0), 0);
  const status = clean(data.order_state);
  if (!status || copies < 1 || copies > 100000) throw new Error("Incomplete order");
  const currency = /^[A-Z]{3}$/.test(data.currency) ? data.currency : null;
  const created = Date.parse(data.created_date);
  await pool.query(`INSERT INTO print_orders(order_id,status,copies,currency,created_at,updated_at)
    VALUES ($1,$2,$3,$4,$5,now()) ON CONFLICT(order_id) DO UPDATE
    SET status=excluded.status,copies=excluded.copies,currency=excluded.currency,
    created_at=excluded.created_at,updated_at=now()`, [id,status,copies,currency,Number.isFinite(created) ? new Date(created) : null]);
}

router.get("/print-edition", async (_req,res) => {
  res.json(await configuration());
});
async function contributorRecords() {
  const { rows: events } = await pool.query("SELECT contributor_id AS \"contributorId\", status, note, created_at AS \"createdAt\" FROM contributor_pack_events ORDER BY id DESC");
  const contributors = contributorPacks.map(p => ({...p, preparedAt:"2027-01-01", status:events.find(e=>e.contributorId===p.id)?.status ?? "prepared", history:events.filter(e=>e.contributorId===p.id).slice(0,20)}));
  return contributors;
}
router.get("/admin/contributor-packs", requireAdmin, async (_req,res) => {
  res.setHeader("Cache-Control","no-store");
  try { res.json({ contributors: await contributorRecords(), mailConfigured:mailReady(), mailSender:mailSender(), testRecipient:testRecipient(), deliveryEnabled:liveDeliveryReady() }); }
  catch { res.status(503).json({error:"Contributor records are temporarily unavailable. Try again."}); }
});
const mailLimit = rateLimit({windowMs:60000,limit:12,legacyHeaders:false});
// An isolated test-only route. The recipient is pinned on the server, not supplied
// by the browser, and no contributor record or private file is touched.
const testLimit=rateLimit({windowMs:60000,limit:4,legacyHeaders:false});
router.get("/admin/contributor-email-test",requireAdmin,async(_req,res)=>{
  const {rows}=await pool.query("SELECT request_id AS id,subject,state,created_at AS \"createdAt\" FROM contributor_mail_events WHERE contributor_id='TEST' ORDER BY created_at DESC LIMIT 10");
  res.json({recipient:testRecipient(),sender:mailSender(),mailConfigured:mailReady(),history:rows});
});
router.post("/admin/contributor-email-test",requireAdmin,testLimit,async(req,res)=>{
  const to=testRecipient();
  if(!to)return res.status(503).json({error:"No private test recipient is configured."});
  if(!mailReady())return res.status(503).json({error:"Zoho Mail must be authorized before a test can be sent."});
  // Do not accept a recipient or contributor ID from the client.
  if("to" in (req.body??{})||"contributorId" in (req.body??{})||!validMessage({...req.body,to}))return res.status(400).json({error:"Confirm a valid test subject and message."});
  const {subject,message,requestId}=req.body;
  const safeSubject=("[TEST] "+subject.trim()).slice(0,180);
  const inserted=await pool.query("INSERT INTO contributor_mail_events(request_id,contributor_id,recipient,subject,state) VALUES ($1,'TEST',$2,$3,'pending') ON CONFLICT DO NOTHING RETURNING request_id",[requestId,to,safeSubject]);
  if(!inserted.rowCount){
    const prior=await pool.query("SELECT state FROM contributor_mail_events WHERE request_id=$1 AND contributor_id='TEST'",[requestId]);
    return prior.rowCount?res.json({state:prior.rows[0].state,reused:true}):res.status(409).json({error:"Request already recorded."});
  }
  const result=await sendContributorEmail(to,safeSubject,message,null);
  await pool.query("UPDATE contributor_mail_events SET state=$2,provider_id=$3,updated_at=now() WHERE request_id=$1 AND contributor_id='TEST'",[requestId,result.state,result.providerId??null]);
  res.json({state:result.state});
});
const packKey = (p: typeof contributorPacks[number]) => "contributor-packs/issue-01/invasion-v1/"+p.id+".zip";
async function packAvailable(p: typeof contributorPacks[number]) {
  try {
    const object=await r2.send(new HeadObjectCommand({Bucket:R2_BUCKET,Key:packKey(p)}),{abortSignal:AbortSignal.timeout(10000)});
    return object.ContentType==="application/zip" && Number(object.ContentLength)>0 && Number(object.ContentLength)<=25*1024*1024;
  } catch(e:any) {
    if(e?.$metadata?.httpStatusCode===404 || e?.name==="NotFound" || e?.name==="NoSuchKey")return false;
    throw e;
  }
}
router.get("/admin/contributor-packs/:id/email", requireAdmin, async (req,res)=>{
  const p=contributorPacks.find(x=>x.id===req.params.id);
  if(!p)return res.status(404).json({error:"Contributor not found."});
  const {rows}=await pool.query("SELECT request_id AS id,recipient,subject,state,created_at AS \"createdAt\" FROM contributor_mail_events WHERE contributor_id=$1 ORDER BY created_at DESC LIMIT 30",[p.id]);
  // Accepted submissions are only suggestions; editor must verify the exact recipient.
  const {rows:contacts}=await pool.query("SELECT DISTINCT name,email,series FROM submissions WHERE status='accepted' AND email IS NOT NULL AND (lower(trim(name))=lower($1) OR lower(trim(series))=lower($2)) LIMIT 20",[p.name,p.series]);
  let stored=false,storageAvailable=true;
  try{stored=await packAvailable(p);}catch{storageAvailable=false;}
  res.json({mailConfigured:mailReady(),deliveryEnabled:liveDeliveryReady(),sender:mailSender(),stored,storageAvailable,contacts:contacts.filter(c=>validEmail(c.email)),history:rows});
});
router.post("/admin/contributor-packs/:id/upload",requireAdmin,mailLimit,async(req,res)=>{
  const p=contributorPacks.find(x=>x.id===req.params.id);
  if(!p)return res.status(404).json({error:"Contributor not found."});
  if(!Number.isSafeInteger(req.body?.bytes)||req.body.bytes<1||req.body.bytes>25*1024*1024||req.body?.confirmed!==true)return res.status(400).json({error:"Confirm the correct ZIP pack, up to 25 MB."});
  if(await packAvailable(p))return res.status(409).json({error:"Corrected pack already stored."});
  const uploadUrl=await getSignedUrl(r2,new PutObjectCommand({Bucket:R2_BUCKET,Key:packKey(p),ContentLength:req.body.bytes,ContentType:"application/zip"}),{expiresIn:300,signableHeaders:new Set(["content-type"])});
  res.json({uploadUrl});
});
router.post("/admin/contributor-packs/:id/email",requireAdmin,mailLimit,async(req,res)=>{
  const p=contributorPacks.find(x=>x.id===req.params.id);
  if(!p)return res.status(404).json({error:"Contributor not found."});
  if(!validMessage(req.body))return res.status(400).json({error:"Verify the recipient, subject and message and confirm before sending."});
  if(!mailReady())return res.status(503).json({error:"Connect Zoho Mail in Render before sending."});
  if(!liveDeliveryReady())return res.status(403).json({error:"Live contributor delivery is locked while testing."});
  if(!await packAvailable(p))return res.status(409).json({error:"The corrected private pack has not been uploaded."});
  const {to,subject,message,requestId}=req.body;
  // A retry with the same request ID is never sent again. Pending/unknown delivery
  // must be reviewed in Zoho Sent mail before submitting a fresh request.
  const prior=await pool.query("SELECT state FROM contributor_mail_events WHERE request_id=$1 AND contributor_id=$2",[requestId,p.id]);
  if(prior.rowCount)return res.json({state:prior.rows[0].state,reused:true});
  const url=await getSignedUrl(r2,new GetObjectCommand({Bucket:R2_BUCKET,Key:packKey(p),ResponseContentType:"application/zip",ResponseContentDisposition:"attachment; filename=\""+p.id+".zip\""}),{expiresIn:604800});
  const inserted=await pool.query("INSERT INTO contributor_mail_events(request_id,contributor_id,recipient,subject,state) VALUES ($1,$2,$3,$4,'pending') ON CONFLICT DO NOTHING RETURNING request_id",[requestId,p.id,to,subject]);
  if(!inserted.rowCount)return res.status(409).json({error:"This request is already recorded. Refresh delivery history."});
  const result=await sendContributorEmail(to,subject,message,url);
  if(result.state==="accepted"){
    // Both audit records commit together; no false success if the provider rejected the email.
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      await client.query("UPDATE contributor_mail_events SET state=$2,provider_id=$3,updated_at=now() WHERE request_id=$1",[requestId,result.state,result.providerId??null]);
      await client.query("INSERT INTO contributor_pack_events(contributor_id,status,note) VALUES ($1,'sent','Accepted by Zoho Mail; inbox delivery not verified')",[p.id]);
      await client.query("COMMIT");
    }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
  }else await pool.query("UPDATE contributor_mail_events SET state=$2,updated_at=now() WHERE request_id=$1",[requestId,result.state]);
  res.json({state:result.state});
});
router.get("/admin/print-edition", requireAdmin, async (_req,res) => {
  const config = await configuration();
  const { rows: orders } = await pool.query("SELECT order_id AS id,status,copies,currency,created_at AS created,updated_at AS updated FROM print_orders ORDER BY updated_at DESC LIMIT 100");
  const { rows: totals } = await pool.query("SELECT status,COUNT(*)::int AS orders,SUM(copies)::int AS copies FROM print_orders GROUP BY status ORDER BY status");
  const { rows: metrics } = await pool.query("SELECT event,COALESCE(SUM(total),0)::int AS total FROM site_metrics WHERE page='issue' AND event IN ('print_click','print_preview') AND day>(now() AT TIME ZONE 'UTC')::date-30 GROUP BY event");
  let contributors;
  try { contributors = await contributorRecords(); }
  catch { /* Keep print settings available if the contributor store is unavailable. */ }
  res.json({ ...config, contributors, apiConfigured: !!key(), webhookConfigured: !!key() && !!secret(), orders, totals, metrics });
});
router.post("/admin/print-edition/contributors/:id", requireAdmin, throttled, async (req,res) => {
  const id=req.params.id;
  if (!contributorPacks.some(p=>p.id===id)) return res.status(404).json({error:"Contributor not found."});
  const status=req.body?.status;
  if (status!=="sent" && status!=="prepared") return res.status(400).json({error:"Invalid delivery status."});
  await pool.query("INSERT INTO contributor_pack_events(contributor_id,status,note) VALUES ($1,$2,$3)",[id,status,clean(req.body?.note,300)]);
  res.json({success:true});
});
router.patch("/admin/print-edition", requireAdmin, async (req,res) => {
  if (typeof req.body?.enabled !== "boolean") return res.status(400).json({error:"Choose enabled or disabled."});
  await pool.query("INSERT INTO print_settings(id,enabled) VALUES (1,$1) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled", [req.body.enabled]);
  res.json(await configuration());
});
router.post("/admin/print-edition/refresh", requireAdmin, throttled, async (req,res) => {
  if (!key()) return res.status(503).json({error:"Configure the Peecho merchant API key on Render first."});
  if (!orderId(req.body?.id)) return res.status(400).json({error:"Enter a valid Peecho order ID."});
  try { await refreshOrder(String(req.body.id)); res.json({success:true}); }
  catch { res.status(502).json({error:"Peecho order could not be verified for Issue 01."}); }
});
router.post("/print-webhook", throttled, async (req,res) => {
  if (!key() || !secret()) return res.sendStatus(503);
  const { order_id, signature } = req.body ?? {};
  if (!orderId(order_id) || typeof signature !== "string" || !/^[a-fA-F0-9]{64}$/.test(signature)) return res.sendStatus(400);
  const expected = createHash("sha256").update(secret()! + String(order_id)).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature,"hex"))) return res.sendStatus(403);
  // The signature covers only the ID. Always query the merchant-authorized API
  // for the current state rather than trusting status, amounts or customer data.
  try { await refreshOrder(String(order_id)); res.sendStatus(204); }
  catch { res.sendStatus(502); }
});
export default router;

