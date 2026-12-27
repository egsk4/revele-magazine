import { dispatchSubmission, notifyEdit } from "../lib/discordQueue";
// PATH IN YOUR REPO: artifacts/api-server/src/routes/admin-subs.ts
//
// Admin CRUD for submissions, stats, analytics, and CSV export.
// All routes require "Authorization: Bearer <token>".

import { pipeline } from "node:stream/promises";
import { exportNames, seriesZip } from "../lib/seriesExport";
import { Router } from "express";
import { randomUUID } from "crypto";
import { db, pool } from "@workspace/db";
import { submissions, featured } from "@workspace/db/schema";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";
import { GetObjectCommand, CopyObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET, deleteUnusedKeys } from "../lib/r2";
import { csvCell } from "../lib/csv";

const router = Router();

const VALID_STATUSES = [
  "received",
  "reviewing",
  "shortlist",
  "accepted",
  "declined",
  "published",
];

router.get("/admin/subs", requireAdmin, async (req, res) => {
  try {
    const { status, search, sort } = req.query as Record<
      string,
      string | undefined
    >;
    const conditions = [];
    if (status && VALID_STATUSES.includes(status))
      conditions.push(eq(submissions.status, status));
    if (
      search !== undefined &&
      (typeof search !== "string" || search.length > 200)
    )
      return res.status(400).json({ error: "Invalid search." });
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      conditions.push(
        or(
          ilike(submissions.name, term),
          ilike(submissions.email, term),
          ilike(submissions.series, term),
        ),
      );
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const orderBy =
      sort === "oldest"
        ? asc(submissions.createdAt)
        : desc(submissions.createdAt);

    const rows = whereClause
      ? await db.select().from(submissions).where(whereClause).orderBy(orderBy)
      : await db.select().from(submissions).orderBy(orderBy);

    res.json({ submissions: rows });
  } catch (err) {
    console.error("Error loading admin submissions");
    res.status(500).json({ error: "Failed to load submissions" });
  }
});

// Delivery metadata only. Keep contact details, webhook URLs and file keys out of polling.
router.get("/admin/submission-alerts", requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT s.id, s.series, s.created_at AS "createdAt", s.discord_sent_at AS "deliveredAt",
        j.due_at AS "retryAt", j.attempts, s.consent_at IS NOT NULL AS "hasConsent"
      FROM submissions s
      LEFT JOIN discord_jobs j ON j.id='submission:'||s.id::text
      ORDER BY (j.id IS NOT NULL) DESC, s.created_at DESC`);
    res.set("Cache-Control", "no-store").json({ alerts: rows });
  } catch {
    res.status(500).json({ error: "Unable to read Discord delivery status." });
  }
});

router.post(
  "/admin/submission-alerts/:id/retry",
  requireAdmin,
  async (req, res) => {
    try {
      // Never reset a cooldown, take an active lease or re-send a confirmed alert.
      const {
        rows: [job],
      } = await pool.query(
        `
      INSERT INTO discord_jobs(id,record_id,created_at)
      SELECT 'submission:'||id::text,id::text,consent_at FROM submissions
      WHERE id::text=$1 AND consent_at IS NOT NULL AND discord_sent_at IS NULL
      ON CONFLICT(id) DO UPDATE SET due_at=now() WHERE discord_jobs.due_at<=now()
      RETURNING id`,
        [String(req.params.id)],
      );
      if (!job)
        return res
          .status(409)
          .json({ error: "Already sent, waiting for retry, or unavailable." });
      dispatchSubmission(job.id);
      return res.status(202).json({ queued: true });
    } catch {
      return res.status(500).json({ error: "Could not queue the alert." });
    }
  },
);

router.get("/admin/stats", requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({ status: submissions.status, count: sql<number>`count(*)` })
      .from(submissions)
      .groupBy(submissions.status);

    const counts: Record<string, number> = {};
    let total = 0;
    for (const row of rows) {
      const n = Number(row.count);
      counts[row.status ?? "received"] = n;
      total += n;
    }

    res.json({
      total,
      received: counts.received ?? 0,
      reviewing: counts.reviewing ?? 0,
      shortlist: counts.shortlist ?? 0,
      accepted: counts.accepted ?? 0,
      declined: counts.declined ?? 0,
      published: counts.published ?? 0,
    });
  } catch (err) {
    console.error("Error loading admin stats");
    res.status(500).json({ error: "Failed to load stats" });
  }
});

router.get("/admin/analytics", requireAdmin, async (_req, res) => {
  try {
    const dailyRows = await db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${submissions.createdAt}), 'YYYY-MM-DD')`,
        total: sql<number>`count(*)`,
      })
      .from(submissions)
      .where(sql`${submissions.createdAt} >= now() - interval '60 days'`)
      .groupBy(sql`date_trunc('day', ${submissions.createdAt})`)
      .orderBy(sql`date_trunc('day', ${submissions.createdAt}) asc`);

    const statusRows = await db
      .select({ status: submissions.status, count: sql<number>`count(*)` })
      .from(submissions)
      .groupBy(submissions.status);

    const byStatus: Record<string, number> = {};
    for (const row of statusRows)
      byStatus[row.status ?? "received"] = Number(row.count);

    res.json({
      daily: dailyRows.map((r) => ({ day: r.day, total: Number(r.total) })),
      byStatus,
    });
  } catch (err) {
    console.error("Error loading analytics");
    res.status(500).json({ error: "Failed to load analytics" });
  }
});

router.get("/admin/export", requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(submissions)
      .orderBy(desc(submissions.createdAt));
    const headers = [
      "id",
      "name",
      "email",
      "instagram",
      "series",
      "issue",
      "status",
      "rating",
      "createdAt",
      "consentAt",
      "consentVersion",
    ];
    const csvLines = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => csvCell((r as any)[h])).join(",")),
    ];

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="revele-submissions.csv"`,
    );
    res.send(csvLines.join("\n"));
  } catch (err) {
    console.error("Error exporting submissions");
    res.status(500).json({ error: "Export failed" });
  }
});

// Record only public status changes, without dates of internal note or rating edits.
function reviewChange(status: string) {
  return {
    status,
    updatedAt: new Date(),
    reviewHistory: sql`CASE WHEN ${submissions.status} IS DISTINCT FROM ${status}::text
    THEN ${submissions.reviewHistory} || jsonb_build_array(jsonb_build_object('status',${status}::text,'at',now()))
    ELSE ${submissions.reviewHistory} END`,
  };
}

router.patch("/admin/subs/:id", requireAdmin, async (req, res) => {
  try {
    const { status } = req.body ?? {};
    if (!status || !VALID_STATUSES.includes(status))
      return res.status(400).json({ error: "Invalid status" });
    const [row] = await db
      .update(submissions)
      .set(reviewChange(status))
      .where(eq(submissions.id, String(req.params.id)))
      .returning({ id: submissions.id });
    if (!row) return res.status(404).json({ error: "Submission not found" });
    const notified = await notifyEdit(
      "Submission status changed to " + status,
      row.id,
    );
    res.json({ success: true, notified });
  } catch (err) {
    console.error("Error updating status");
    res.status(500).json({ error: "Failed to update status" });
  }
});

// Edit the details a submitter typed in (fixes typos, corrects credits, etc.).
// Files, consent record, status and notes are not editable here.
const EDITABLE_TEXT_FIELDS = {
  name: { max: 200, required: true },
  email: { max: 200, required: true },
  instagram: { max: 100, required: false },
  series: { max: 300, required: true },
  credits: { max: 3000, required: true },
  story: { max: 5000, required: false },
  issue: { max: 200, required: true },
} as const;

router.patch("/admin/subs/:id/details", requireAdmin, async (req, res) => {
  try {
    const body = req.body ?? {};
    const update: Partial<typeof submissions.$inferInsert> = {};

    for (const [field, rule] of Object.entries(EDITABLE_TEXT_FIELDS)) {
      if (!(field in body)) continue;
      const raw = body[field];
      if (raw !== null && typeof raw !== "string")
        return res.status(400).json({ error: `Invalid ${field}` });
      const value = (raw ?? "").trim();
      if (value.length > rule.max)
        return res
          .status(400)
          .json({ error: `${field} is too long (max ${rule.max} characters)` });
      if (!value && rule.required)
        return res.status(400).json({ error: `${field} is required` });
      (update as Record<string, string | null>)[field] = value || null;
    }

    if (typeof update.email === "string") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(update.email))
        return res
          .status(400)
          .json({ error: "Please enter a valid email address" });
      update.email = update.email.toLowerCase();
    }
    if (Object.keys(update).length === 0)
      return res.status(400).json({ error: "Nothing to update" });

    const rows = await db
      .update(submissions)
      .set({ ...update, updatedAt: new Date() })
      .where(eq(submissions.id, String(req.params.id)))
      .returning();
    if (rows.length === 0)
      return res.status(404).json({ error: "Submission not found" });
    const notified = await notifyEdit(
      "Submission edited",
      String(req.params.id),
    );
    res.json({ success: true, submission: rows[0], notified });
  } catch (err) {
    console.error("Error editing submission");
    res.status(500).json({ error: "Failed to save changes" });
  }
});

router.patch("/admin/subs/:id/read", requireAdmin, async (req, res) => {
  try {
    const { isRead } = req.body ?? {};
    await db
      .update(submissions)
      .set({ isRead: Boolean(isRead), updatedAt: new Date() })
      .where(eq(submissions.id, String(req.params.id)));
    res.json({ success: true });
  } catch (err) {
    console.error("Error updating read state");
    res.status(500).json({ error: "Failed to update" });
  }
});

router.patch("/admin/subs/:id/notes", requireAdmin, async (req, res) => {
  try {
    const { notes } = req.body ?? {};
    if (typeof notes !== "string" || notes.length > 20000)
      return res.status(400).json({ error: "Invalid notes." });
    await db
      .update(submissions)
      .set({
        notes: typeof notes === "string" ? notes : "",
        updatedAt: new Date(),
      })
      .where(eq(submissions.id, String(req.params.id)));
    res.json({ success: true });
  } catch (err) {
    console.error("Error saving notes");
    res.status(500).json({ error: "Failed to save notes" });
  }
});

router.patch("/admin/subs/:id/rating", requireAdmin, async (req, res) => {
  try {
    const { rating } = req.body ?? {};
    const n = Number(rating);
    if (!Number.isInteger(n) || n < 0 || n > 5)
      return res.status(400).json({ error: "Rating must be 0-5" });
    await db
      .update(submissions)
      .set({ rating: n, updatedAt: new Date() })
      .where(eq(submissions.id, String(req.params.id)));
    res.json({ success: true });
  } catch (err) {
    console.error("Error saving rating");
    res.status(500).json({ error: "Failed to save rating" });
  }
});

// Deleting a submission also deletes its photos (except ones a featured entry still uses).
async function purgeFiles(ids: string[]) {
  const rows = await db
    .select({ files: submissions.files })
    .from(submissions)
    .where(inArray(submissions.id, ids));
  await deleteUnusedKeys(rows.flatMap((r) => r.files ?? []));
}

router.delete("/admin/subs/:id", requireAdmin, async (req, res) => {
  try {
    await purgeFiles([String(req.params.id)]);
    await db
      .delete(submissions)
      .where(eq(submissions.id, String(req.params.id)));
    res.json({ success: true });
  } catch (err) {
    console.error("Error deleting submission");
    res.status(500).json({ error: "Failed to delete" });
  }
});

router.post("/admin/subs/bulk", requireAdmin, async (req, res) => {
  try {
    const { ids, action, status } = req.body ?? {};
    if (!Array.isArray(ids) || ids.length === 0)
      return res.status(400).json({ error: "No ids provided" });

    if (!ids.every((i: unknown) => typeof i === "string"))
      return res.status(400).json({ error: "Invalid ids" });

    if (action === "delete") {
      await purgeFiles(ids);
      await db.delete(submissions).where(inArray(submissions.id, ids));
    } else if (action === "status") {
      if (!status || !VALID_STATUSES.includes(status))
        return res.status(400).json({ error: "Invalid status" });
      await db
        .update(submissions)
        .set(reviewChange(status))
        .where(inArray(submissions.id, ids));
    } else {
      return res.status(400).json({ error: "Unknown action" });
    }
    await notifyEdit(
      action === "delete"
        ? "Bulk deletion"
        : "Bulk status changed to " + status,
      ids.length + " submissions",
    );
    res.json({ success: true });
  } catch (err) {
    console.error("Error in bulk action");
    res.status(500).json({ error: "Bulk action failed" });
  }
});

router.post("/admin/subs/:id/feature", requireAdmin, async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(submissions)
      .where(eq(submissions.id, String(req.params.id)))
      .limit(1);
    if (rows.length === 0)
      return res.status(404).json({ error: "Submission not found" });
    const sub = rows[0];

    // Copy the photos so deleting the submission's files later cannot break the published page.
    const images = await Promise.all(
      (sub.files || []).map(async (key) => {
        const copyKey = `featured/${randomUUID()}.${key.split(".").pop()}`;
        await r2.send(
          new CopyObjectCommand({
            Bucket: R2_BUCKET,
            CopySource: `${R2_BUCKET}/${key}`,
            Key: copyKey,
          }),
        );
        return copyKey;
      }),
    );

    await db.insert(featured).values({
      id: randomUUID(),
      series: sub.series,
      photographer: sub.name,
      instagram: sub.instagram,
      issue: sub.issue,
      story: sub.story,
      credits: sub.credits,
      status: "draft",
      submissionId: sub.id,
      images,
      sortOrder: 0,
    });

    res.json({ success: true });
  } catch (err) {
    console.error("Error promoting to featured");
    res.status(500).json({ error: "Failed to add to featured" });
  }
});

router.delete("/admin/subs/:id/files", requireAdmin, async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(submissions)
      .where(eq(submissions.id, String(req.params.id)))
      .limit(1);
    const sub = rows[0];
    if (!sub) return res.status(404).json({ error: "Submission not found" });
    const fileKeys = sub.files || [];
    const deletedCount = await deleteUnusedKeys(fileKeys);
    await db
      .update(submissions)
      .set({ files: [] })
      .where(eq(submissions.id, String(req.params.id)));
    res.json({ success: true, deletedCount });
  } catch (err) {
    console.error("Error deleting files");
    res.status(500).json({ error: "Failed to delete files" });
  }
});

router.get("/admin/subs/:id/download", requireAdmin, async (req, res) => {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  try {
    const [sub] = await db
      .select()
      .from(submissions)
      .where(eq(submissions.id, String(req.params.id)))
      .limit(1);
    if (!sub?.files?.length) return res.sendStatus(404);
    async function* read(key: string) {
      const object = await r2.send(
        new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }),
        {
          abortSignal: controller.signal,
        },
      );
      if (!object.Body) throw new Error("Missing original");
      yield* object.Body.transformToWebStream();
    }
    const names = exportNames(sub);
    res.set("Cache-Control", "private, no-store");
    if (req.query.frame !== undefined) {
      const index = names.frames.indexOf(String(req.query.frame));
      if (index < 0) return res.sendStatus(404);
      res.attachment(names.frames[index]);
      await pipeline(read(sub.files[index]), res);
    } else {
      res.attachment(names.archive);
      await pipeline(seriesZip(sub, read), res);
    }
  } catch {
    if (!res.headersSent && !res.destroyed) res.sendStatus(502);
    else res.destroy();
  }
});

router.get("/admin/subs/:id/files", requireAdmin, async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(submissions)
      .where(eq(submissions.id, String(req.params.id)))
      .limit(1);
    const sub = rows[0];
    if (!sub) return res.status(404).json({ error: "Submission not found" });
    const fileKeys = sub.files || [];
    const urls = await Promise.all(
      fileKeys.map(async (key) => {
        const command = new GetObjectCommand({ Bucket: R2_BUCKET, Key: key });
        const url = await getSignedUrl(r2, command, { expiresIn: 600 });
        return { key, url };
      }),
    );
    res
      .set("Cache-Control", "private, no-store")
      .json({ files: urls, ...exportNames(sub) });
  } catch (err) {
    console.error("Error generating file URLs");
    res.status(500).json({ error: "Failed to load files" });
  }
});

export default router;
