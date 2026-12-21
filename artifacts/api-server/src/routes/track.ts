// PATH IN YOUR REPO: artifacts/api-server/src/routes/track.ts
//
// GET /api/track/:email -> { found, submission? }

import { Router } from "express";
import { publicLimiter } from "../middleware/rateLimit";
import { db } from "@workspace/db";
import { submissions } from "@workspace/db/schema";
import { desc, eq } from "drizzle-orm";

const router = Router();

router.get("/track/:email", publicLimiter, async (req, res) => {
  try {
    const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return res.status(400).json({ error: "A valid email is required" });
    }

    const rows = await db
      .select()
      .from(submissions)
      .where(eq(submissions.email, email))
      .orderBy(desc(submissions.createdAt))
      .limit(20);

    if (rows.length === 0) return res.json({ found: false });

    // One entry per issue the person submitted to, newest first. Only issue, status and date: no name or series.
    const list = rows.map((r) => ({ issue: r.issue, status: r.status, submitted: r.createdAt }));
    res.json({ found: true, submissions: list, submission: list[0] }); // `submission` keeps already-loaded pages working

  } catch (err) {
    console.error("Error tracking submission:", err);
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
