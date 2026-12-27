import { publicItems } from "../lib/publicSnapshot";
import { Router, raw } from "express";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { requireAdmin } from "../middleware/requireAdmin";
import { rateLimit } from "express-rate-limit";
import { assetName, assetExtension, metric } from "../lib/publication";
import { PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET } from "../lib/r2";

const router = Router();
const types = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

router.post(
  "/admin/site-images",
  requireAdmin,
  raw({ type: Object.values(types), limit: "10mb" }),
  async (req, res) => {
    const ext = Buffer.isBuffer(req.body) && assetExtension(req.body);
    if (!ext || req.headers["content-type"] !== types[ext])
      return res
        .status(400)
        .json({ error: "Choose a JPG, PNG or WebP image." });
    const file = randomUUID() + "." + ext;
    await r2.send(
      new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key: "site/" + file,
        ContentType: types[ext],
        Body: req.body,
      }),
    );
    await pool.query("INSERT INTO site_images(file) VALUES ($1)", [file]);
    res.status(201).json({ file });
  },
);
router.get("/admin/site-images", requireAdmin, async (_req, res) => {
  const { rows } = await pool.query(
    "SELECT file FROM site_images ORDER BY created_at DESC LIMIT 150",
  );
  res
    .set("Cache-Control", "no-store")
    .json({ files: rows.map((row) => row.file) });
});
// Only serve randomly named editorial assets. Submission originals are never accepted.
const redirects = publicItems(async (file) =>
  getSignedUrl(
    r2,
    new GetObjectCommand({ Bucket: R2_BUCKET, Key: "site/" + file }),
    { expiresIn: 3600 },
  ),
);
router.get("/site-images/:file", async (req, res) => {
  const file = String(req.params.file);
  if (!assetName.test(file)) return res.sendStatus(404);
  const url = await redirects.get(file);
  res.set("Cache-Control", "public, max-age=1800").redirect(url);
});

// No cookie, identifier, user agent, referrer, URL, email or IP is stored in these counters.
const counterLimit = rateLimit({
  windowMs: 60000,
  limit: 90,
  legacyHeaders: false,
});
router.post("/metrics", counterLimit, async (req, res) => {
  const values = metric(req.body);
  if (!values) return res.sendStatus(400);
  const { page, event, device } = values;
  await pool.query(
    `INSERT INTO site_metrics(day,page,event,device,total)
   SELECT (now() AT TIME ZONE 'UTC')::date,$1,$2,$3,1 FROM settings
   WHERE id='main' AND (site->>'analytics') IS DISTINCT FROM 'false'
   ON CONFLICT(day,page,event,device) DO UPDATE SET total=site_metrics.total+1`,
    [page, event, device],
  );
  res.sendStatus(204);
});
router.get("/admin/traffic", requireAdmin, async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days))
    ? Number(req.query.days)
    : 7;
  const { rows } = await pool.query(
    `SELECT to_char(day,'YYYY-MM-DD') AS day,page,event,device,total
  FROM site_metrics WHERE day>(now() AT TIME ZONE 'UTC')::date-$1::int ORDER BY day`,
    [days],
  );
  res.set("Cache-Control", "no-store").json({ days, rows });
});
export default router;
