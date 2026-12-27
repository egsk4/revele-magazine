// PATH IN YOUR REPO: artifacts/api-server/src/routes/submit.ts
//
// POST /api/submit  body: { name, email, instagram, series, credits, story?, issue, files, consent: true }
// story is optional. consent must be true (agreement to the Terms of Service and Privacy Policy).

import { Router } from "express";
import { contactOf } from "../lib/memberAuth";
import { requireMember } from "../middleware/requireMember";
import { memberReadLimiter, memberWriteLimiter } from "../middleware/rateLimit";
import { randomUUID } from "crypto";
import { db, pool } from "@workspace/db";
import { accepting } from "../lib/publication";
import { callOpen, closedMessage } from "../lib/call";
import { submissions, settings } from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";
import { dispatchSubmission } from "../lib/discordQueue";
import { TERMS_VERSION } from "../lib/terms";
import { InvalidImage, discardCopies, sealSeries } from "../lib/verifiedImage";
import { INCOMING_KEY, SUBMISSION_KEY } from "../lib/uploadKeys";

const LIMITS = {
  name: 200,
  email: 200,
  instagram: 100,
  series: 300,
  credits: 3000,
  story: 5000,
  issue: 200,
} as const;
const tooLong = (v: unknown, max: number) =>
  typeof v === "string" && v.trim().length > max;

const router = Router();
class UsedUpload extends Error {}

// Avoid verifying and copying the same files once per simultaneous retry.
// The database receipt remains authoritative across instances and restarts.
const submitting = new Map<string, Promise<void>>();

function validIntent(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
async function receipt(owner: string, intent: string) {
  const { rows } = await pool.query(
    "SELECT submission_id FROM series_receipts WHERE owner_id=$1 AND intent=$2",
    [owner, intent],
  );
  return rows[0]?.submission_id as string | undefined;
}
const accepted = (id: string) => ({
  id,
  message: "Your submission has been received.",
});
router.post(
  "/members/receipt",
  requireMember,
  memberReadLimiter,
  async (req, res) => {
    const intent = req.body?.intent;
    if (!validIntent(intent))
      return res.status(400).json({ error: "Invalid draft ID." });
    const id = await receipt(res.locals.member.id, intent);
    res.json(id ? accepted(id) : { id: null });
  },
);
router.post("/submit", requireMember, memberWriteLimiter, async (req, res) => {
  let sealed: string[] = [];
  const ownerId: string = res.locals.member.id;
  const intent = req.body?.intent;
  if (intent !== undefined && !validIntent(intent))
    return res.status(400).json({ error: "Invalid draft ID." });
  const key = intent ? JSON.stringify([ownerId, intent]) : undefined;
  let release: (() => void) | undefined;
  try {
    if (key) {
      const pending = submitting.get(key);
      if (pending) {
        await pending;
        const saved = await receipt(ownerId, intent);
        if (saved) return res.json(accepted(saved));
        return res
          .status(409)
          .json({
            error:
              "The previous attempt was not confirmed. Check My account and retry.",
          });
      }
      submitting.set(
        key,
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
    }
    if (intent) {
      const previous = await receipt(ownerId, intent);
      if (previous) return res.json(accepted(previous));
    }
    if (!(await callOpen())) return res.status(403).json(closedMessage);
    const {
      name,
      email,
      instagram,
      series,
      credits,
      story,
      issue,
      files,
      consent,
    } = req.body ?? {};

    if (consent !== true) {
      return res.status(400).json({
        error:
          "Please agree to the Terms of Service and Privacy Policy to submit.",
      });
    }

    if (
      (instagram != null && typeof instagram !== "string") ||
      (story != null && typeof story !== "string") ||
      typeof name !== "string" ||
      !name.trim() ||
      !email ||
      typeof email !== "string" ||
      !contactOf(email) ||
      (issue != null && typeof issue !== "string") ||
      typeof series !== "string" ||
      !series.trim() ||
      typeof credits !== "string" ||
      !credits.trim() ||
      !Array.isArray(files) ||
      files.length < 6 ||
      files.length > 20 ||
      !files.every((f: unknown) => typeof f === "string" && f.length > 0)
    ) {
      return res.status(400).json({
        error: "Please fill in all required fields and include 6 to 20 images.",
      });
    }

    if (
      tooLong(name, LIMITS.name) ||
      tooLong(email, LIMITS.email) ||
      tooLong(instagram, LIMITS.instagram) ||
      tooLong(series, LIMITS.series) ||
      tooLong(credits, LIMITS.credits) ||
      tooLong(story, LIMITS.story) ||
      tooLong(issue, LIMITS.issue)
    ) {
      return res.status(400).json({
        error:
          "One of the fields is too long or the email address is not valid.",
      });
    }

    // Only keys made by /api/upload-url, each one really uploaded, an image, and not oversized.
    const uniqueFiles = [...new Set(files as string[])];
    if (
      uniqueFiles.length !== files.length ||
      !uniqueFiles.every((k) => SUBMISSION_KEY.test(k) || INCOMING_KEY.test(k))
    ) {
      return res.status(400).json({ error: "Invalid file list." });
    }

    if (
      req.body.username !== undefined &&
      req.body.username !== res.locals.member.username
    )
      return res.status(409).json({
        error: "Your account changed. Please start a new submission.",
      });
    const owned = await pool.query(
      "SELECT object_key FROM photographer_uploads WHERE owner_id=$1 AND object_key=ANY($2::text[]) AND expires_at>now()",
      [ownerId, uniqueFiles],
    );
    if (owned.rows.length !== uniqueFiles.length)
      return res.status(400).json({
        error:
          "Uploads have expired or do not belong to this account. Upload the series again.",
      });
    try {
      sealed = await sealSeries(uniqueFiles);
    } catch (err) {
      if (err instanceof InvalidImage)
        return res
          .status(400)
          .json({ error: "Check image formats, contents and file sizes." });
      return res.status(503).json({
        error: "We could not verify your photographs. Please try again.",
      });
    }

    const cleanName = name.trim();
    const cleanSeries = series.trim();

    const cleanStory =
      typeof story === "string" && story.trim() ? story.trim() : null;
    const cleanInstagram =
      typeof instagram === "string" && instagram.trim()
        ? instagram.trim()
        : null;
    const submissionId = randomUUID();

    // A successful response means the submission and its alert are both durable.
    const jobId = "submission:" + submissionId;
    const saved = await db.transaction(async (tx) => {
      // Recheck after verifying uploads and lock out concurrent closures until commit.
      const [config] = await tx
        .select()
        .from(settings)
        .where(eq(settings.id, "main"))
        .for("share");
      if (!config || !accepting(config)) return "closed";
      if (
        req.body.revision !== undefined &&
        req.body.revision !== config.revision
      )
        return "changed";
      if (intent) {
        const reserved =
          await tx.execute(sql`INSERT INTO series_receipts(owner_id,intent,submission_id)
         VALUES (${ownerId},${intent},${submissionId}) ON CONFLICT(owner_id,intent) DO NOTHING RETURNING submission_id`);
        if (!reserved.rows.length) return "duplicate";
      }
      // Consume the complete batch exactly once, even on a concurrent retry.
      const keyList = sql.join(
        uniqueFiles.map((key) => sql`${key}`),
        sql`,`,
      );
      const consumed =
        await tx.execute(sql`DELETE FROM photographer_uploads WHERE owner_id=${ownerId}
        AND object_key IN (${keyList}) AND expires_at>now() RETURNING object_key`);
      if (consumed.rows.length !== uniqueFiles.length) throw new UsedUpload();
      const cleanIssue =
        (config.site.issue || "Issue 01") +
        " — " +
        (config.site.title || "The First Gaze");
      await tx.insert(submissions).values({
        ownerId,
        id: submissionId,
        name: cleanName,
        email: email.trim().toLowerCase(),
        instagram: cleanInstagram,
        series: cleanSeries,
        credits: credits.trim(),
        story: cleanStory,
        issue: cleanIssue,
        status: "received",
        isRead: false,
        rating: 0,
        files: sealed,
        consentAt: new Date(),
        consentVersion: config.revision
          ? TERMS_VERSION + "-r" + config.revision
          : TERMS_VERSION,
      });
      await tx.execute(
        sql`INSERT INTO discord_jobs(id, record_id) VALUES (${jobId}, ${submissionId})`,
      );
      return true;
    });
    if (saved !== true) await discardCopies(sealed);
    if (saved === "duplicate") {
      const previous = await receipt(ownerId, intent);
      if (previous) return res.json(accepted(previous));
      return res
        .status(409)
        .json({ error: "Check My account before retrying." });
    }
    if (saved === "closed") return res.status(403).json(closedMessage);
    if (saved === "changed")
      return res.status(409).json({
        error:
          "The site changed while uploading. Review the current issue and terms before sending again.",
      });
    dispatchSubmission(jobId);
    void discardCopies(uniqueFiles);

    res.json({
      id: submissionId,
      message: "Your submission has been received.",
    });
  } catch (err) {
    // Never delete originals after an ambiguous database commit.
    if (err instanceof UsedUpload) await discardCopies(sealed);
    if (err instanceof UsedUpload)
      return res.status(409).json({
        error:
          "These uploads were already used. Refresh your account before retrying.",
      });
    console.error("Error saving submission");
    res.status(500).json({ error: "Submission failed. Please try again." });
  } finally {
    if (key && release) {
      submitting.delete(key);
      release();
    }
  }
});

export default router;
