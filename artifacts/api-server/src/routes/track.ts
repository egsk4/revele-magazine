// The email-only tracking endpoint was retired. Private lookups require a member session.
import { Router } from "express";
const router = Router();
router.get("/track/:email", (_req, res) => {
  res
    .set("Cache-Control", "no-store")
    .status(410)
    .json({ error: "Open My account to check submissions securely." });
});
export default router;
