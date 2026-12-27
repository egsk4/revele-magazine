import { publicSnapshot, publicItems } from "../lib/publicSnapshot";
// PATH IN YOUR REPO: artifacts/api-server/src/routes/featured-public.ts
//
// GET /api/featured        -> { featured: [...] } (published only)
// GET /api/featured/:id    -> { item }

import { Router } from "express";
import { readerLimiter } from "../middleware/rateLimit";
import { db } from "@workspace/db";
import { featured } from "@workspace/db/schema";
import { and, eq, asc } from "drizzle-orm";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { FEATURED_KEY } from "../lib/uploadKeys";
import { r2, R2_BUCKET } from "../lib/r2";

async function signImages(keys: string[] | null | undefined) {
  const list = (keys || []).filter((key) => FEATURED_KEY.test(key));
  return Promise.all(
    list.map(async (key) => {
      const command = new GetObjectCommand({ Bucket: R2_BUCKET, Key: key });
      return getSignedUrl(r2, command, { expiresIn: 3600 });
    }),
  );
}

const router = Router();

const gallery = publicSnapshot(async () => {
  const rows = await db
    .select()
    .from(featured)
    .where(eq(featured.status, "published"))
    .orderBy(asc(featured.sortOrder), asc(featured.createdAt));

  const withUrls = await Promise.all(
    rows.map(async ({ images, submissionId: _privateId, ...row }) => ({
      ...row,
      imageUrls: await signImages(images),
    })),
  );
  return withUrls;
});
const stories = publicItems(async (id) => {
  const rows = await db
    .select()
    .from(featured)
    .where(and(eq(featured.id, id), eq(featured.status, "published")))
    .limit(1);

  if (rows.length === 0) return null;
  const { images, submissionId: _privateId, ...fields } = rows[0];
  const item = { ...fields, imageUrls: await signImages(images) };
  return item;
});
export function clearFeatures() {
  gallery.clear();
  stories.clear();
}
router.get("/featured", readerLimiter(), async (_req, res) => {
  try {
    const withUrls = await gallery.get();
    res.json({ featured: withUrls });
  } catch (err) {
    console.error("Error loading featured");
    res.status(500).json({ error: "Failed to load featured content" });
  }
});

router.get("/featured/:id", readerLimiter(), async (req, res) => {
  try {
    const item = await stories.get(String(req.params.id));
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json({ item });
  } catch (err) {
    console.error("Error loading featured item");
    res.status(500).json({ error: "Failed to load feature" });
  }
});

export default router;
