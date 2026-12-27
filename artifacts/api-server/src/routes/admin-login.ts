import { Router } from "express";
import { pool } from "@workspace/db";
import { loginLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../middleware/requireAdmin";
import {
  confirmAdmin,
  createAdminSession,
  rotateAdmin,
} from "../lib/adminAuth";
import {
  validPassword,
  digest,
  encodePassword,
  issueCode,
  matchesCode,
  normalizeCode,
} from "../lib/memberAuth";
import { newSeed, wrapSeed, readSeed, validStep } from "../lib/editorFactor";

const router = Router();
const retry = { error: "Please sign in again." };
const fresh = { error: "Enter a fresh authenticator code." };
router.post("/admin/login", loginLimiter, async (req, res) => {
  const { password, code } = req.body ?? {};
  const record = await confirmAdmin(password);
  if (!record) return res.status(401).json({ error: "Incorrect password." });
  let step = null,
    recovered = false;
  if (record.factor) {
    if (record.recovery_digest && matchesCode(code, record.recovery_digest)) {
      // One-use backup requires the correct password and invalidates every session.
      record.factor = record.recovery_digest = null;
      if (!(await rotateAdmin(record, null)))
        return res.status(409).json(retry);
      record.revision++;
      recovered = true;
    } else {
      if (!code) return res.json({ ...fresh, secondFactor: true });
      step = validStep(await readSeed(record.factor, password), code);
      if (step === null)
        return res.status(401).json({ ...fresh, secondFactor: true });
    }
  }
  const token = await createAdminSession(record.revision, step);
  if (!token)
    return res
      .status(401)
      .json(record.factor ? { ...fresh, secondFactor: true } : retry);
  res.json({
    token,
    loginTime: new Date().toISOString(),
    twoStep: !!record.factor,
    recovered,
  });
});
router.post("/admin/activity", requireAdmin, (_req, res) => {
  res.json({ success: true });
});
router.post("/admin/logout", requireAdmin, async (_req, res) => {
  await pool.query("DELETE FROM editorial_sessions WHERE digest=$1", [
    res.locals.editorialSession,
  ]);
  res.json({ success: true });
});

router.post(
  "/admin/security/setup",
  requireAdmin,
  loginLimiter,
  async (req, res) => {
    const { current } = req.body ?? {};
    const record = await confirmAdmin(current);
    if (!record || record.factor)
      return res
        .status(400)
        .json({ error: "Check your password and two-step settings." });
    const secret = newSeed(),
      backup = issueCode();
    const saved = await pool.query(
      `UPDATE editorial_sessions SET setup_factor=$1,setup_digest=$2,setup_until=now()+interval '10 minutes'
    WHERE digest=$3 AND revision=$4 RETURNING 1`,
      [
        await wrapSeed(secret, current),
        digest(normalizeCode(backup)),
        res.locals.editorialSession,
        record.revision,
      ],
    );
    if (!saved.rows.length) return res.status(409).json(retry);
    res.json({ secret, backup });
  },
);

router.post(
  "/admin/security/enable",
  requireAdmin,
  loginLimiter,
  async (req, res) => {
    const { current, code } = req.body ?? {};
    const record = await confirmAdmin(current);
    if (!record || record.factor)
      return res
        .status(400)
        .json({ error: "Check your password and two-step settings." });
    const {
      rows: [setup],
    } = await pool.query(
      `SELECT setup_factor,setup_digest FROM editorial_sessions
    WHERE digest=$1 AND revision=$2 AND setup_until>now()`,
      [res.locals.editorialSession, record.revision],
    );
    if (!setup)
      return res
        .status(409)
        .json({ error: "Setup expired. Close and start again." });
    const step = validStep(await readSeed(setup.setup_factor, current), code);
    if (step === null) return res.status(400).json(fresh);
    record.factor = setup.setup_factor;
    record.recovery_digest = setup.setup_digest;
    if (!(await rotateAdmin(record, step))) return res.status(409).json(retry);
    res.json({ success: true });
  },
);

router.post(
  ["/admin/password", "/admin/security/disable"],
  requireAdmin,
  loginLimiter,
  async (req, res) => {
    const { current, password, code } = req.body ?? {};
    const disable = req.path.toLowerCase().endsWith("/disable");
    if (!disable && (!validPassword(password) || password === current))
      return res
        .status(400)
        .json({ error: "Choose a different password of 12–128 characters." });
    const record = await confirmAdmin(current);
    if (!record)
      return res.status(400).json({ error: "Check the current password." });
    let step = null;
    if (record.factor) {
      const seed = await readSeed(record.factor, current);
      step = validStep(seed, code);
      if (step === null) return res.status(400).json(fresh);
      if (disable) record.factor = record.recovery_digest = null;
      else record.factor = await wrapSeed(seed, password);
    } else if (disable) return res.status(409).json(retry);
    if (!disable) record.password_hash = await encodePassword(password);
    if (!(await rotateAdmin(record, step))) return res.status(409).json(fresh);
    res.json({ success: true });
  },
);
export default router;
