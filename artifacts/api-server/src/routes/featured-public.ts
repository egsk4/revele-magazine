// PATH IN YOUR REPO: artifacts/api-server/src/routes/featured-public.ts
//
// GET /api/featured        -> { featured: [...] } (published only)
// GET /api/featured/:id    -> { item }

import { Router } from "express";
import { publicLimiter } from "../middleware/rateLimit";
import { db } from "@workspace/db";
import { featured } from "@workspace/db/schema";
import { and, eq, asc } from "drizzle-orm";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET } from "../lib/r2";

async function signImages(keys: string[] | null | undefined) {
  const list = keys || [];
  return Promise.all(
    list.map(async (key) => {
      const command = new GetObjectCommand({ Bucket: R2_BUCKET, Key: key });
      return getSignedUrl(r2, command, { expiresIn: 3600 });
    })
  );
}

const router = Router();

router.get("/featured", publicLimiter, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(featured)
      .where(eq(featured.status, "published"))
      .orderBy(asc(featured.sortOrder), asc(featured.createdAt));

    const withUrls = await Promise.all(rows.map(async (row) => ({ ...row, imageUrls: await signImages(row.images) })));
    res.json({ featured: withUrls });
  } catch (err) {
    console.error("Error loading featured:", err);
    res.status(500).json({ error: "Failed to load featured content" });
  }
});

router.get("/featured/:id", publicLimiter, async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(featured)
      .where(and(eq(featured.id, String(req.params.id)), eq(featured.status, "published")))
      .limit(1);

    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    const item = { ...rows[0], imageUrls: await signImages(rows[0].images) };
    res.json({ item });
  } catch (err) {
    console.error("Error loading featured item:", err);
    res.status(500).json({ error: "Failed to load feature" });
  }
});

export default router;
