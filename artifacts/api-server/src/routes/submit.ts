// PATH IN YOUR REPO: artifacts/api-server/src/routes/submit.ts
//
// POST /api/submit  body: { name, email, instagram, series, credits, story?, issue, files, consent: true }
// story is optional. consent must be true (agreement to the Terms of Service and Privacy Policy).

import { Router } from "express";
import { writeLimiter } from "../middleware/rateLimit";
import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import { submissions } from "@workspace/db/schema";
import { sendDiscordWebhook } from "../lib/discordWebhook";
import { TERMS_VERSION } from "../lib/terms";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { r2, R2_BUCKET } from "../lib/r2";
import { SUBMISSION_KEY } from "../lib/uploadKeys";

const MAX_FILE_SIZE = 300 * 1024 * 1024;
const LIMITS = { name: 200, email: 200, instagram: 100, series: 300, credits: 3000, story: 5000, issue: 200 } as const;
const tooLong = (v: unknown, max: number) => typeof v === "string" && v.trim().length > max;

const router = Router();

router.post("/submit", writeLimiter, async (req, res) => {
  try {
    const { name, email, instagram, series, credits, story, issue, files, consent } = req.body ?? {};

    if (consent !== true) {
      return res.status(400).json({ error: "Please agree to the Terms of Service and Privacy Policy to submit." });
    }

    if (
      !name || typeof name !== "string" ||
      !email || typeof email !== "string" || !email.includes("@") ||
      !series || typeof series !== "string" ||
      !credits || typeof credits !== "string" ||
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
    // A missing object means the upload never finished. Any other storage error (permissions, network)
    // must not block every submission, so it is logged and the file is accepted (the key itself is already validated).
    for (const Key of uniqueFiles) {
      try {
        const h = await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key }));
        if ((h.ContentLength ?? 0) <= 0 || (h.ContentLength ?? 0) > MAX_FILE_SIZE || !h.ContentType?.startsWith("image/")) {
          return res.status(400).json({ error: "One or more uploads are missing or too large. Please try again." });
        }
      } catch (err) {
        const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
        if (e.name === "NotFound" || e.$metadata?.httpStatusCode === 404) {
          return res.status(400).json({ error: "One or more uploads did not finish. Please try again." });
        }
        console.error("Could not verify upload", Key, e.name);
      }
    }

    const cleanName = name.trim();
    const cleanSeries = series.trim();
    const cleanIssue = typeof issue === "string" ? issue.trim() : "Issue 01 — The First Gaze";

    const cleanStory = typeof story === "string" && story.trim() ? story.trim() : null;
    const cleanInstagram = typeof instagram === "string" && instagram.trim() ? instagram.trim() : null;
    const submissionId = randomUUID();

    await db.insert(submissions).values({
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
      consentVersion: TERMS_VERSION,
    });

    sendDiscordWebhook(process.env.SUBMISSIONS_WEBHOOK, {
      title: `📸 New Submission — ${cleanSeries}`,
      color: 0xd4af37,
      fields: [
        { name: "👤 Photographer", value: cleanName, inline: true },
        { name: "📧 Email", value: email.trim().toLowerCase(), inline: true },
        { name: "📸 Instagram", value: cleanInstagram ?? "Not provided", inline: true },
        { name: "📖 Issue", value: cleanIssue, inline: true },
        { name: "🆔 Submission ID", value: submissionId, inline: false },
        { name: "🖼️ Images", value: `${files.length} file(s)`, inline: true },
        { name: "🎬 Team Credits", value: credits.trim().slice(0, 1000), inline: false },
        { name: "✍️ Story (optional)", value: cleanStory ? cleanStory.slice(0, 1000) : "Not provided", inline: false },
        { name: "✅ Consent", value: `Agreed to Terms of Service and Privacy Policy (version ${TERMS_VERSION})`, inline: false },
      ],
      footer: { text: "Submitted via revelemagazine.com — Revele Submissions System" },
      timestamp: new Date().toISOString(),
    });

    res.json({ message: "Your submission has been received." });
  } catch (err) {
    console.error("Error saving submission:", err);
    res.status(500).json({ error: "Submission failed. Please try again." });
  }
});

export default router;
