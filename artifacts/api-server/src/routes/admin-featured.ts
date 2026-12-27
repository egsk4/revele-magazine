import { clearFeatures } from "./featured-public";
import { clearSelection } from "./home-picks";
import { notifyEdit } from "../lib/discordQueue";
// PATH IN YOUR REPO: artifacts/api-server/src/routes/admin-featured.ts
//
// Admin CRUD for the Featured Editor. All routes require "Authorization: Bearer <token>".

import { Router } from "express";
import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import { featured, settings } from "@workspace/db/schema";
import { asc, eq } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";
import { PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET } from "../lib/r2";
import { EXT_FOR_TYPE, FEATURED_KEY } from "../lib/uploadKeys";
import { pruneStoryPicks } from "../lib/homePicks";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FEATURED_IMAGE_SIZE = 50 * 1024 * 1024; // 50MB

import { verifyImage } from "../lib/verifiedImage";
const router = Router();

async function validPhotos(images: unknown) {
  if (
    !Array.isArray(images) ||
    images.length > 50 ||
    !images.every((key) => typeof key === "string" && FEATURED_KEY.test(key))
  )
    return false;
  try {
    for (let start = 0; start < images.length; start += 4) {
      await Promise.all(
        images
          .slice(start, start + 4)
          .map((key) => verifyImage(key, 300 * 1024 ** 2)),
      );
    }
    return true;
  } catch {
    return false;
  }
}

// Lock the story first, then the selection, in the same order as the picker.
async function pruneSelection(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  id: string,
  story: typeof featured.$inferSelect | null,
) {
  const [row] = await tx
    .select({ picks: settings.homePicks })
    .from(settings)
    .where(eq(settings.id, "main"))
    .for("update");
  if (!row?.picks.length) return;
  const homePicks = pruneStoryPicks(row.picks, id, story);
  if (homePicks.length !== row.picks.length) {
    await tx.update(settings).set({ homePicks }).where(eq(settings.id, "main"));
  }
}

router.get("/admin/featured", requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(featured)
      .orderBy(asc(featured.sortOrder), asc(featured.createdAt));
    const withUrls = await Promise.all(
      rows.map(async (row) => ({
        ...row,
        imageUrls: await Promise.all(
          (row.images || []).map(async (key) => {
            const command = new GetObjectCommand({
              Bucket: R2_BUCKET,
              Key: key,
            });
            const url = await getSignedUrl(r2, command, { expiresIn: 3600 });
            return { key, url };
          }),
        ),
      })),
    );
    const [selection] = await db
      .select({ picks: settings.homePicks })
      .from(settings)
      .where(eq(settings.id, "main"));
    res
      .set("Cache-Control", "no-store")
      .json({ featured: withUrls, homePicks: selection?.picks ?? [] });
  } catch (err) {
    console.error("Error loading admin featured");
    res.status(500).json({ error: "Failed to load featured entries" });
  }
});

router.post("/admin/featured", requireAdmin, async (req, res) => {
  try {
    const {
      series,
      photographer,
      instagram,
      issue,
      credits,
      story,
      status,
      images,
    } = req.body ?? {};
    if (
      [series, photographer, credits, story].some(
        (v) => typeof v !== "string" || !v.trim() || v.length > 10000,
      ) ||
      [instagram, issue].some(
        (v) => v != null && (typeof v !== "string" || v.length > 500),
      ) ||
      (status !== undefined && !["draft", "published"].includes(status))
    ) {
      return res
        .status(400)
        .json({ error: "Please fill in all required fields." });
    }

    if (images !== undefined && !(await validPhotos(images)))
      return res
        .status(400)
        .json({ error: "Check your image files and try again." });
    const id = randomUUID();
    await db.insert(featured).values({
      id,
      series: String(series).trim(),
      photographer: String(photographer).trim(),
      instagram: typeof instagram === "string" ? instagram.trim() : null,
      issue: typeof issue === "string" ? issue.trim() : "Issue 01",
      credits: String(credits).trim(),
      story: String(story).trim(),
      status: status === "published" ? "published" : "draft",
      images: Array.isArray(images)
        ? images.filter((k) => typeof k === "string" && FEATURED_KEY.test(k))
        : [],
      sortOrder: 0,
    });

    clearFeatures();
    clearSelection();
    const notified = await notifyEdit("Featured story created", id);
    res.json({ success: true, notified });
  } catch (err) {
    console.error("Error creating featured entry");
    res.status(500).json({ error: "Failed to save entry" });
  }
});

router.patch("/admin/featured/:id", requireAdmin, async (req, res) => {
  try {
    const {
      status,
      series,
      photographer,
      instagram,
      issue,
      credits,
      story,
      sortOrder,
      images,
    } = req.body ?? {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    const text = {
      series,
      photographer,
      instagram,
      issue,
      credits,
      story,
    } as Record<string, unknown>;
    for (const [k, v] of Object.entries(text)) {
      if (v === undefined) continue;
      if (
        typeof v !== "string" ||
        v.length > 10000 ||
        (["series", "photographer"].includes(k) && !v.trim())
      )
        return res.status(400).json({ error: `Invalid ${k}` });
      updates[k] = v.trim();
    }
    if (status !== undefined) {
      if (status !== "draft" && status !== "published")
        return res.status(400).json({ error: "Invalid status" });
      updates.status = status;
    }
    if (sortOrder !== undefined) {
      if (!Number.isInteger(sortOrder))
        return res.status(400).json({ error: "Invalid sortOrder" });
      updates.sortOrder = sortOrder;
    }
    if (images !== undefined) {
      if (!(await validPhotos(images))) {
        return res.status(400).json({ error: "Invalid images" });
      }
      updates.images = images;
    }

    const id = String(req.params.id);
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(featured)
        .set(updates)
        .where(eq(featured.id, id))
        .returning();
      if (!row) return false;
      await pruneSelection(tx, id, row);
      return true;
    });
    if (!updated)
      return res.status(404).json({ error: "Featured story not found" });
    clearFeatures();
    clearSelection();
    const notified = await notifyEdit("Featured story edited", id);
    res.json({ success: true, notified });
  } catch (err) {
    console.error("Error updating featured entry");
    res.status(500).json({ error: "Failed to update entry" });
  }
});

router.delete("/admin/featured/:id", requireAdmin, async (req, res) => {
  try {
    const id = String(req.params.id);
    const deleted = await db.transaction(async (tx) => {
      const [row] = await tx
        .delete(featured)
        .where(eq(featured.id, id))
        .returning({ id: featured.id });
      if (!row) return false;
      await pruneSelection(tx, id, null);
      return true;
    });
    if (!deleted)
      return res.status(404).json({ error: "Featured story not found" });
    clearFeatures();
    clearSelection();
    const notified = await notifyEdit("Featured story deleted", id);
    res.json({ success: true, notified });
  } catch (err) {
    console.error("Error deleting featured entry");
    res.status(500).json({ error: "Failed to delete entry" });
  }
});

router.post("/admin/featured/upload-url", requireAdmin, async (req, res) => {
  try {
    const { filename, contentType, fileSize } = req.body ?? {};
    if (!filename || typeof filename !== "string")
      return res.status(400).json({ error: "filename is required" });
    if (!contentType || !ALLOWED_IMAGE_TYPES.has(contentType))
      return res.status(400).json({ error: "File must be JPG, PNG, or WEBP" });
    if (!Number.isInteger(fileSize) || fileSize <= 0)
      return res.status(400).json({ error: "fileSize is required" });
    if (fileSize > MAX_FEATURED_IMAGE_SIZE)
      return res.status(400).json({ error: "File exceeds 50MB limit" });

    const fileKey = `featured/${randomUUID()}.${EXT_FOR_TYPE[contentType]}`;
    const command = new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: fileKey,
      ContentType: contentType,
      ContentLength: fileSize,
    });
    const uploadUrl = await getSignedUrl(r2, command, {
      expiresIn: 300,
      signableHeaders: new Set(["content-type"]),
    });
    res.json({ uploadUrl, fileKey });
  } catch (err) {
    console.error("Error generating featured upload URL");
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

export default router;
