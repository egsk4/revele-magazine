import { clearPublication } from "./settings";
import { Router } from "express";
import { db, pool } from "@workspace/db";
import { settings } from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";
import { requireAdmin } from "../middleware/requireAdmin";
import { notifyEdit } from "../lib/discordQueue";
import { pageList, validSite } from "../lib/publication";

const router = Router();
router.get("/admin/versions", requireAdmin, async (_req, res) => {
  const { rows } =
    await pool.query(`SELECT revision,site,hidden_pages AS "hiddenPages",deadline,saved_at AS "savedAt"
   FROM site_versions ORDER BY revision DESC LIMIT 8`);
  res.set("Cache-Control", "no-store").json({ versions: rows });
});

router.patch("/admin/settings", requireAdmin, async (req, res) => {
  const { site, hiddenPages, deadline, revision } = req.body ?? {};
  const changes: Partial<typeof settings.$inferInsert> = {};
  if (site !== undefined) {
    if (!validSite(site) || !Number.isInteger(revision))
      return res.status(400).json({
        error: "Check your text, links and images before publishing.",
      });
    changes.site = site;
  }
  if (hiddenPages !== undefined) {
    const pages = pageList(hiddenPages);
    if (!pages)
      return res.status(400).json({ error: "Invalid page selection." });
    changes.hiddenPages = pages;
  }
  if (deadline !== undefined) {
    if (
      deadline !== null &&
      (typeof deadline !== "string" || !Number.isFinite(Date.parse(deadline)))
    )
      return res.status(400).json({ error: "Invalid deadline." });
    changes.deadline = deadline === null ? null : new Date(deadline);
  }
  if (!Object.keys(changes).length)
    return res.status(400).json({ error: "No changes supplied." });
  const updated = await db.transaction(async (tx) => {
    await tx.insert(settings).values({ id: "main" }).onConflictDoNothing();
    const [before] = await tx
      .select()
      .from(settings)
      .where(eq(settings.id, "main"))
      .for("update");
    if (!before || (revision !== undefined && before.revision !== revision))
      return null;
    await tx.execute(sql`INSERT INTO site_versions(revision,site,hidden_pages,deadline)
      SELECT revision,site,hidden_pages,deadline FROM settings WHERE id='main'`);
    const [after] = await tx
      .update(settings)
      .set({ ...changes, revision: before.revision + 1 })
      .where(eq(settings.id, "main"))
      .returning();
    return after;
  });
  if (!updated)
    return res.status(409).json({
      error:
        "The site changed elsewhere. Reload the latest version before publishing.",
    });
  clearPublication();
  const notified = await notifyEdit(
    "Website settings published",
    "Revision " + updated.revision,
  );
  const { homePicks: _, id, ...data } = updated;
  res.json({ ...data, success: true, serverTime: Date.now(), notified });
});
export default router;
