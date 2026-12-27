// PATH IN YOUR REPO: artifacts/api-server/src/routes/settings.ts
//
// GET /api/settings exposes public content and visibility only.

import { Router } from "express";
import { publicSnapshot } from "../lib/publicSnapshot";
import { readerLimiter } from "../middleware/rateLimit";
import { db } from "@workspace/db";
import { settings } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router = Router();
const SETTINGS_ID = "main";

const publication = publicSnapshot(async () => {
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.id, SETTINGS_ID))
    .limit(1);
  const deadline = rows[0]?.deadline ?? null;
  return { rows, deadline };
});

export const clearPublication = publication.clear;

router.get("/settings", readerLimiter(), async (_req, res) => {
  try {
    const { rows, deadline } = await publication.get();
    res.set("Cache-Control", "no-store").json({
      serverTime: Date.now(),
      site: rows[0]?.site ?? {},
      revision: rows[0]?.revision ?? 0,
      hiddenPages: rows[0]?.hiddenPages ?? ["mood"],
      deadline: deadline ? new Date(deadline).toISOString() : null,
    });
  } catch (err) {
    console.error("Error loading settings");
    res.status(500).json({ error: "Failed to load settings" });
  }
});

export default router;
