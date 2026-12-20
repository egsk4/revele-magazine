// PATH IN YOUR REPO: artifacts/api-server/src/routes/submit.ts
//
// POST /api/submit  body: { name, email, instagram, series, credits, story?, issue, files, consent: true }
// story is optional. consent must be true (agreement to the Terms of Service and Privacy Policy).

import { Router } from "express";
import { publicLimiter } from "../middleware/rateLimit";
import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import { submissions } from "@workspace/db/schema";
import { sendDiscordWebhook } from "../lib/discordWebhook";
import { TERMS_VERSION } from "../lib/terms";

const router = Router();

router.post("/submit", publicLimiter, async (req, res) => {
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
