import { Router } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { pool } from "@workspace/db";
import { rateLimit } from "express-rate-limit";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();
const publication = "2549464";
const contributorPacks = [{"id":"RV-01-01","name":"Veronika Solianikova","series":"Pretty Awkward","role":"Photography","pages":[6,7,8,9],"creditPage":44,"pack":"REVELE_Issue01_Contributor_01_veronika-solianikova.zip"},{"id":"RV-01-02","name":"Aymane Hamama","series":"Beauty in Ruins","role":"Photography","pages":[10,11,12,13],"creditPage":44,"pack":"REVELE_Issue01_Contributor_02_aymane-hamama.zip"},{"id":"RV-01-03","name":"Erika Fernández","series":"Melancolía","role":"Photography","pages":[14,15,16,17],"creditPage":44,"pack":"REVELE_Issue01_Contributor_03_erika-fernández.zip"},{"id":"RV-01-04","name":"Steef Jansen","series":"The Body Remembers","role":"Photography & creative direction","pages":[18,19,20,21,42,43],"creditPage":44,"pack":"REVELE_Issue01_Contributor_04_steef-jansen.zip"},{"id":"RV-01-05","name":"Nicole Oberhofer","series":"The Unseen Self","role":"Photography, concept & creative direction","pages":[22,23,24,25],"creditPage":44,"pack":"REVELE_Issue01_Contributor_05_nicole-oberhofer.zip"},{"id":"RV-01-06","name":"Mehrdad Mosaferi","series":"Tide","role":"Photography","pages":[26,27,28,29],"creditPage":45,"pack":"REVELE_Issue01_Contributor_06_mehrdad-mosaferi.zip"},{"id":"RV-01-07","name":"Sergey Borisov","series":"Between the Raindrops","role":"Photography","pages":[30,31,32,33],"creditPage":45,"pack":"REVELE_Issue01_Contributor_07_sergey-borisov.zip"},{"id":"RV-01-08","name":"Marco Franco","series":"Unseen Power","role":"Photography","pages":[5,34,35,36,37],"creditPage":45,"pack":"REVELE_Issue01_Contributor_08_marco-franco.zip"},{"id":"RV-01-09","name":"Mia Conolly","series":"CHAMA","role":"Photography & direction","pages":[1,2,38,39,40,41,46,47],"creditPage":45,"pack":"REVELE_Issue01_Contributor_09_mia-conolly.zip"},{"id":"RV-01-10","name":"Olga Kireytseva","series":"Between the Raindrops","role":"Model, stylist & shoot organizer","pages":[30,31,32,33],"creditPage":45,"pack":"REVELE_Issue01_Contributor_10_olga-kireytseva.zip"}];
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
  try { res.json({ contributors: await contributorRecords() }); }
  catch { res.status(503).json({error:"Contributor records are temporarily unavailable. Try again."}); }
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
