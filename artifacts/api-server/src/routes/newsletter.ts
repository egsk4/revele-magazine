// PATH IN YOUR REPO: artifacts/api-server/src/routes/newsletter.ts
//
// Handles newsletter signups.
// POST /api/newsletter  body: { "email": "someone@example.com" } -> { "success": true }

import { Router } from "express";
import { writeLimiter } from "../middleware/rateLimit";
import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import { newsletter } from "@workspace/db/schema";
import { eq, and, or, lt, isNull } from "drizzle-orm";
import { sendDiscordWebhook } from "../lib/discordWebhook";

import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();

async function deliver(email: string, manual = false) {
  // Claim one attempt. A timed-out worker can be retried after one minute.
  const [row] = await db
    .update(newsletter)
    .set({ discordAttempt: new Date() })
    .where(
      and(
        eq(newsletter.email, email),
        manual ? undefined : isNull(newsletter.discordSent),
        or(isNull(newsletter.discordAttempt), lt(newsletter.discordAttempt, new Date(Date.now() - 60000))),
      ),
    )
    .returning();
  if (!row) return null;
  const sent = await sendDiscordWebhook(process.env.NEWSLETTER_WEBHOOK, {
    title: manual ? "Newsletter signup • resend" : "New newsletter subscriber",
    color: 0xd4af37,
    fields: [{ name: "Email", value: row.email }],
    timestamp: (row.createdAt ?? new Date()).toISOString(),
  });
  if (sent) {
    await db.update(newsletter).set({ discordSent: new Date(), discordAttempt: null }).where(eq(newsletter.id, row.id));
  }
  return sent;
}

router.post("/newsletter", writeLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "A valid email is required" });
  }
  try {
    await db.insert(newsletter).values({ id: randomUUID(), email }).onConflictDoNothing();
  } catch {
    return res.status(500).json({ error: "Failed to save signup" });
  }
  // Registration survives Discord outages. Never reveal subscription history publicly.
  try {
    await deliver(email);
  } catch {
    console.error("Newsletter notification tracking failed");
  }
  res.json({ success: true });
});

router.post("/admin/newsletter/resend", requireAdmin, async (req, res) => {
  try {
    const sent = await deliver(
      String(req.body?.email ?? "")
        .trim()
        .toLowerCase(),
      true,
    );
    if (sent === null)
      return res
        .status(409)
        .json({ error: "No matching signup or a recent delivery attempt. Check the email or retry in a minute." });
    if (!sent)
      return res.status(502).json({ error: "Discord delivery failed. Check NEWSLETTER_WEBHOOK and the API logs." });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Could not verify delivery." });
  }
});

export default router;
