import { Router } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "@workspace/db";
import { featured, settings } from "@workspace/db/schema";
import { parsePicks, publishedPicks, type PickRef } from "../lib/homePicks";
import { notifyEdit } from "../lib/discordQueue";
import { r2, R2_BUCKET } from "../lib/r2";
import { publicLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();

// Resolve on every read. A deleted image or unpublished story must leave the public selection.
async function resolvePicks(refs: PickRef[]) {
  if (!refs.length) return [];
  const rows = await db
    .select({
      id: featured.id,
      status: featured.status,
      images: featured.images,
      photographer: featured.photographer,
      series: featured.series,
    })
    .from(featured)
    .where(
      and(
        eq(featured.status, "published"),
        inArray(
          featured.id,
          refs.map((p) => p.storyId),
        ),
      ),
    );
  return publishedPicks(refs, rows);
}

router.get("/home-picks", publicLimiter, async (_req, res) => {
  try {
    const [row] = await db
      .select({ picks: settings.homePicks })
      .from(settings)
      .where(eq(settings.id, "main"));
    const picks = await resolvePicks(parsePicks(row?.picks) ?? []);
    const photos = await Promise.all(
      picks.map(async ({ key, ...credit }) => ({
        ...credit,
        url: await getSignedUrl(
          r2,
          new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }),
          { expiresIn: 3600 },
        ),
      })),
    );
    res.set("Cache-Control", "no-store").json({ photos });
  } catch {
    res.status(500).json({ error: "Could not load the homepage selection." });
  }
});

router.put("/admin/home-picks", requireAdmin, async (req, res) => {
  const picks = parsePicks(req.body?.picks);
  if (!picks)
    return res
      .status(400)
      .json({ error: "Select up to five different photographs." });
  try {
    const available = await resolvePicks(picks);
    if (available.length !== picks.length) {
      return res
        .status(409)
        .json({
          error:
            "A selection is no longer in a published, credited story. Refresh Featured and try again.",
        });
    }
    await db
      .insert(settings)
      .values({ id: "main", homePicks: picks })
      .onConflictDoUpdate({ target: settings.id, set: { homePicks: picks } });
    const notified = await notifyEdit("Homepage selection updated", "main");
    res.json({ success: true, notified });
  } catch {
    res.status(500).json({ error: "Could not save the homepage selection." });
  }
});

export default router;
