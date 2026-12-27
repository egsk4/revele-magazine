// PATH IN YOUR REPO: artifacts/api-server/src/routes/submit.ts
//
// POST /api/submit  body: { name, email, instagram, series, credits, story?, issue, files, consent: true }
// story is optional. consent must be true (agreement to the Terms of Service and Privacy Policy).

import { Router } from "express";
import {requireMember} from "../middleware/requireMember";
import { memberWriteLimiter } from "../middleware/rateLimit";
import { randomUUID } from "crypto";
import { db,pool } from "@workspace/db";
import { accepting } from "../lib/publication";
import {callOpen,closedMessage} from "../lib/call";
import { submissions, settings } from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";
import { dispatchSubmission } from "../lib/discordQueue";
import { TERMS_VERSION } from "../lib/terms";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { r2, R2_BUCKET } from "../lib/r2";
import { SUBMISSION_KEY } from "../lib/uploadKeys";

const MAX_FILE_SIZE = 300 * 1024 * 1024;
const LIMITS = { name: 200, email: 200, instagram: 100, series: 300, credits: 3000, story: 5000, issue: 200 } as const;
const tooLong = (v: unknown, max: number) => typeof v === "string" && v.trim().length > max;

const router = Router();
class UsedUpload extends Error {}

router.post("/submit", requireMember, memberWriteLimiter, async (req, res) => {
  try {
    if (!(await callOpen())) return res.status(403).json(closedMessage);
    const { name, email, instagram, series, credits, story, issue, files, consent } = req.body ?? {};

    if (consent !== true) {
      return res.status(400).json({ error: "Please agree to the Terms of Service and Privacy Policy to submit." });
    }

    if (
      typeof name !== "string" || !name.trim() ||
      !email || typeof email !== "string" || !email.includes("@") ||
      typeof series !== "string" || !series.trim() ||
      typeof credits !== "string" || !credits.trim() ||
      !Array.isArray(files) || files.length < 6 || files.length > 20 ||
      !files.every((f: unknown) => typeof f === "string" && f.length > 0)
    ) {
      return res.status(400).json({ error: "Please fill in all required fields and include 6 to 20 images." });
    }

    if (
      tooLong(name, LIMITS.name) || tooLong(email, LIMITS.email) || tooLong(instagram, LIMITS.instagram) ||
      tooLong(series, LIMITS.series) || tooLong(credits, LIMITS.credits) || tooLong(story, LIMITS.story) ||
      tooLong(issue, LIMITS.issue) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({ error: "One of the fields is too long or the email address is not valid." });
    }

    // Only keys made by /api/upload-url, each one really uploaded, an image, and not oversized.
    const uniqueFiles = [...new Set(files as string[])];
    if (uniqueFiles.length !== files.length || !uniqueFiles.every((k) => SUBMISSION_KEY.test(k))) {
      return res.status(400).json({ error: "Invalid file list." });
    }
    const ownerId:string = res.locals.member.id;
    if(req.body.username !== undefined && req.body.username !== res.locals.member.username)
      return res.status(409).json({error:"Your account changed. Please start a new submission."});
    const owned = await pool.query("SELECT object_key FROM photographer_uploads WHERE owner_id=$1 AND object_key=ANY($2::text[]) AND expires_at>now()", [ownerId,uniqueFiles]);
    if(owned.rows.length!==uniqueFiles.length) return res.status(400).json({error:"Uploads have expired or do not belong to this account. Upload the series again."});
    // Bound concurrency so a 20-photo series doesn't take 20 storage round trips.
    let total = 0;
    for (let start = 0; start < uniqueFiles.length; start += 4) {
      try {
        const objects = await Promise.all(uniqueFiles.slice(start, start + 4).map(
          (Key) => r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key })),
        ));
        for (const h of objects) {
          total += h.ContentLength ?? 0;
          if (!h.ContentLength || h.ContentLength > MAX_FILE_SIZE || total > 1024 ** 3 ||
              !["image/jpeg", "image/png", "image/tiff"].includes(h.ContentType ?? "")) {
            return res.status(400).json({ error: "Please check the image formats and file size limits." });
          }
        }
      } catch {
        return res.status(503).json({ error: "We could not verify your photographs. Please try again." });
      }
    }

    const cleanName = name.trim();
    const cleanSeries = series.trim();


    const cleanStory = typeof story === "string" && story.trim() ? story.trim() : null;
    const cleanInstagram = typeof instagram === "string" && instagram.trim() ? instagram.trim() : null;
    const submissionId = randomUUID();

    // A successful response means the submission and its alert are both durable.
    const jobId = "submission:" + submissionId;
    const saved = await db.transaction(async (tx) => {
      // Recheck after verifying uploads and lock out concurrent closures until commit.
      const [config] = await tx.select().from(settings).where(eq(settings.id, "main")).for("share");
      if (!config || !accepting(config)) return "closed";
      if (req.body.revision !== undefined && req.body.revision !== config.revision) return "changed";
      // Consume the complete batch exactly once, even on a concurrent retry.
      const keyList=sql.join(uniqueFiles.map(key=>sql`${key}`),sql`,`);
      const consumed=await tx.execute(sql`DELETE FROM photographer_uploads WHERE owner_id=${ownerId}
        AND object_key IN (${keyList}) AND expires_at>now() RETURNING object_key`);
      if(consumed.rows.length!==uniqueFiles.length) throw new UsedUpload();
      const cleanIssue=(config.site.issue||"Issue 01")+" — "+(config.site.title||"The First Gaze");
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
        files,
        consentAt: new Date(),
        consentVersion: config.revision ? TERMS_VERSION + "-r" + config.revision : TERMS_VERSION,
      });
      await tx.execute(sql`INSERT INTO discord_jobs(id, record_id) VALUES (${jobId}, ${submissionId})`);
      return true;
    });
    if (saved === "closed") return res.status(403).json(closedMessage);
    if (saved === "changed") return res.status(409).json({ error: "The site changed while uploading. Review the current issue and terms before sending again." });
    dispatchSubmission(jobId);

    res.json({ id:submissionId, message: "Your submission has been received." });
  } catch (err) {
    if(err instanceof UsedUpload)return res.status(409).json({error:"These uploads were already used. Refresh your account before retrying."});
    console.error("Error saving submission");
    res.status(500).json({ error: "Submission failed. Please try again." });
  }
});

export default router;
