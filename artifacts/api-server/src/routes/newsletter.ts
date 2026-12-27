// PATH IN YOUR REPO: artifacts/api-server/src/routes/newsletter.ts
//
// Handles newsletter signups.
// POST /api/newsletter  body: { "email": "someone@example.com" } -> { "success": true }

import { Router } from "express";
import { writeLimiter } from "../middleware/rateLimit";
import { registerSubscriber, resendSubscriber } from "../lib/discordQueue";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();

router.post("/newsletter", writeLimiter, async (req, res) => {
  if(process.env.NEWSLETTER_ENABLED!=="true")return res.status(410).json({error:"Newsletter signups are paused."});
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "A valid email is required" });
  }
  try {
    await registerSubscriber(email);
  } catch {
    return res.status(500).json({ error: "Failed to save signup" });
  }
  res.json({ success: true });
});

router.post("/admin/newsletter/resend", requireAdmin, async (req, res) => {
  try {
    const sent = await resendSubscriber(
      String(req.body?.email ?? "")
        .trim()
        .toLowerCase(),
    );
    if (sent === null)
      return res.status(409).json({ error: "No matching signup or a notification is already queued." });
    if (sent !== "sent")
      return res
        .status(202)
        .json({ success: false, error: "Notification queued. Discord has not confirmed delivery yet." });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Could not verify delivery." });
  }
});

export default router;
