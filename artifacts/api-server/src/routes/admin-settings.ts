import { notifyEdit } from "../lib/discordQueue";
// PATH IN YOUR REPO: artifacts/api-server/src/routes/admin-settings.ts
//
// PATCH /api/admin/settings  body: { deadline: ISOString }

import { Router } from "express";
import { db } from "@workspace/db";
import { settings } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();
const SETTINGS_ID = "main";

router.patch("/admin/settings", requireAdmin, async (req, res) => {
  try {
    const { deadline, hiddenPages } = req.body ?? {};
    if (hiddenPages !== undefined) {
      const optional = ["mood", "press", "about"];
      if (!Array.isArray(hiddenPages) || hiddenPages.some((p) => !optional.includes(p))) {
        return res.status(400).json({ error: "Invalid page selection" });
      }
      const pages = optional.filter((p) => hiddenPages.includes(p));
      await db
        .insert(settings)
        .values({ id: SETTINGS_ID, hiddenPages: pages })
        .onConflictDoUpdate({ target: settings.id, set: { hiddenPages: pages } });
      return res.json({ success: true, hiddenPages: pages });
    }
    if (!deadline || isNaN(new Date(deadline).getTime())) {
      return res.status(400).json({ error: "A valid deadline is required" });
    }
    const parsed = new Date(deadline);

    const existing = await db.select().from(settings).where(eq(settings.id, SETTINGS_ID)).limit(1);
    if (existing.length === 0) {
      await db.insert(settings).values({ id: SETTINGS_ID, deadline: parsed });
    } else {
      await db.update(settings).set({ deadline: parsed }).where(eq(settings.id, SETTINGS_ID));
    }

    await notifyEdit("Submission deadline updated", parsed.toISOString());
    res.json({ success: true, deadline: parsed.toISOString() });
  } catch (err) {
    console.error("Error saving settings:", err);
    res.status(500).json({ error: "Failed to save settings" });
  }
});

export default router;
