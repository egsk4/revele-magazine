import { exportNames } from "../lib/seriesExport";
import { Router, type Response } from "express";
import { memberReadLimiter } from "../middleware/rateLimit";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET } from "../lib/r2";
import { SUBMISSION_KEY } from "../lib/uploadKeys";
import { requireMember } from "../middleware/requireMember";
import { requireAdmin } from "../middleware/requireAdmin";
import {
  AuthBusy,
  checkPassword,
  contactOf,
  digest,
  encodePassword,
  issueCode,
  matchesCode,
  normalizeCode,
  token,
  usernameOf,
  validPassword,
} from "../lib/memberAuth";
const router = Router();
router.post(
  "/members/draft-key",
  requireMember,
  memberReadLimiter,
  async (req, res) => {
    if (req.body?.username !== res.locals.member.username)
      return res.status(409).json({ error: "Account changed." });
    const {
      rows: [owner],
    } = await pool.query(
      "UPDATE photographers SET draft_key=COALESCE(draft_key,$2) WHERE id=$1 RETURNING draft_key",
      [res.locals.member.id, token()],
    );
    res.json({ key: owner.draft_key });
  },
);
const message = {
  error: "Too many attempts. Wait a few minutes before trying again.",
};
const throttle = rateLimit({
  windowMs: 15 * 60000,
  limit: 120,
  legacyHeaders: false,
  message,
});
const byAccount = rateLimit({
  windowMs: 15 * 60000,
  limit: 8,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => usernameOf(req.body?.username) || "invalid",
  message,
});
const byMember = rateLimit({
  windowMs: 15 * 60000,
  limit: 12,
  legacyHeaders: false,
  keyGenerator: (_req, res) => res.locals.member.id,
  message,
});
const badLogin = (res: Response) =>
  res.status(401).json({ error: "Check your username and password." });
const expired = (res: Response) =>
  res
    .status(409)
    .json({ error: "Your credentials changed. Please sign in again." });
const limited = (res: Response) =>
  res.status(503).json({ error: "Sign-in is busy. Please try again shortly." });

router.use(["/members", "/admin/member-claims"], (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

router.post("/members/signup", throttle, byAccount, async (req, res) => {
  const username = usernameOf(req.body?.username),
    password = req.body?.password;
  if (!username || !validPassword(password))
    return res.status(400).json({
      error:
        "Use a 3–32 character username and a password of 12–128 characters.",
    });
  const sessionToken = token(),
    recovery = issueCode();
  try {
    const hash = await encodePassword(password);
    const result = await pool.query(
      `WITH account AS (
   INSERT INTO photographers (id,username,password_hash,recovery_hash) VALUES ($1,$2,$3,$4)
   ON CONFLICT (username) DO NOTHING RETURNING id)
   INSERT INTO photographer_sessions(digest,owner_id) SELECT $5,id FROM account RETURNING owner_id`,
      [
        randomUUID(),
        username,
        hash,
        digest(normalizeCode(recovery)),
        digest(sessionToken),
      ],
    );
    if (!result.rows.length)
      return res
        .status(409)
        .json({ error: "That username is taken. Sign in or choose another." });
    res.status(201).json({ sessionToken, recovery, username });
  } catch (e) {
    if (e instanceof AuthBusy) return limited(res);
    throw e;
  }
});
router.post("/members/login", throttle, byAccount, async (req, res) => {
  const username = usernameOf(req.body?.username),
    password = req.body?.password;
  if (!username || !validPassword(password)) return badLogin(res);
  const {
    rows: [row],
  } = await pool.query(
    "SELECT id,password_hash,auth_epoch FROM photographers WHERE username=$1",
    [username],
  );
  try {
    if (!(await checkPassword(password, row?.password_hash)))
      return badLogin(res);
  } catch (e) {
    if (e instanceof AuthBusy) return limited(res);
    throw e;
  }
  const sessionToken = token();
  // Lock against a simultaneous password change so old credentials cannot create a later session.
  const result = await pool.query(
    `WITH valid AS (SELECT id,auth_epoch FROM photographers WHERE id=$1 AND password_hash=$2 AND auth_epoch=$4 FOR UPDATE)
  INSERT INTO photographer_sessions(digest,owner_id,auth_epoch) SELECT $3,id,auth_epoch FROM valid RETURNING owner_id`,
    [row.id, row.password_hash, digest(sessionToken), row.auth_epoch],
  );
  if (!result.rows.length) return expired(res);
  res.json({ sessionToken, username });
});

async function rotate(
  res: Response,
  row: {
    id: string;
    username: string;
    password_hash: string;
    recovery_hash: string;
  },
  password: string,
) {
  const sessionToken = token(),
    recovery = issueCode();
  let hash;
  try {
    hash = await encodePassword(password);
  } catch (e) {
    if (e instanceof AuthBusy) return limited(res);
    throw e;
  }
  const result = await pool.query(
    `WITH changed AS (
   UPDATE photographers SET password_hash=$1,recovery_hash=$2,auth_epoch=auth_epoch+1
   WHERE id=$3 AND password_hash=$4 AND recovery_hash=$5 RETURNING id,auth_epoch),
  revoked AS (DELETE FROM photographer_sessions WHERE owner_id IN (SELECT id FROM changed))
  INSERT INTO photographer_sessions(digest,owner_id,auth_epoch) SELECT $6,id,auth_epoch FROM changed RETURNING owner_id`,
    [
      hash,
      digest(normalizeCode(recovery)),
      row.id,
      row.password_hash,
      row.recovery_hash,
      digest(sessionToken),
    ],
  );
  if (!result.rows.length) return expired(res);
  res.json({ sessionToken, recovery, username: row.username });
}
router.post("/members/recover", throttle, byAccount, async (req, res) => {
  const { password, recovery } = req.body ?? {};
  const username = usernameOf(req.body?.username);
  if (!validPassword(password))
    return res
      .status(400)
      .json({ error: "Use a new password of 12–128 characters." });
  const {
    rows: [row],
  } = await pool.query(
    "SELECT id,username,password_hash,recovery_hash FROM photographers WHERE username=$1",
    [username],
  );
  if (!row || !matchesCode(recovery, row.recovery_hash))
    return res
      .status(400)
      .json({ error: "Check the username and recovery key." });
  return rotate(res, row, password);
});
router.post("/members/password", requireMember, byMember, async (req, res) => {
  const { password, oldPassword } = req.body ?? {};
  if (
    !validPassword(password) ||
    !validPassword(oldPassword) ||
    password === oldPassword
  )
    return res.status(400).json({
      error:
        "Check the current password and choose a different password of 12–128 characters.",
    });
  const {
    rows: [row],
  } = await pool.query(
    "SELECT id,username,password_hash,recovery_hash FROM photographers WHERE id=$1",
    [res.locals.member.id],
  );
  try {
    if (!row || !(await checkPassword(oldPassword, row.password_hash)))
      return res.status(400).json({ error: "Check your current password." });
  } catch (e) {
    if (e instanceof AuthBusy) return limited(res);
    throw e;
  }
  return rotate(res, row, password);
});
router.post("/members/logout", requireMember, async (req, res) => {
  if (req.body?.all === true)
    await pool.query(
      `WITH changed AS (
    UPDATE photographers SET auth_epoch=auth_epoch+1 WHERE id=$1 RETURNING id)
    DELETE FROM photographer_sessions WHERE owner_id IN (SELECT id FROM changed)`,
      [res.locals.member.id],
    );
  else
    await pool.query("DELETE FROM photographer_sessions WHERE digest=$1", [
      res.locals.sessionDigest,
    ]);
  res.json({ success: true });
});

router.post(
  "/members/session",
  requireMember,
  memberReadLimiter,
  async (req, res) => {
    const { id, username, joined } = res.locals.member;
    if (req.body?.identityOnly === true)
      return res.json({ member: { username, joined } });
    const { rows } = await pool.query(
      `SELECT id,series,issue,status,created_at AS "createdAt",
   cardinality(files) AS "photoCount" FROM submissions
   WHERE owner_id=$1 ORDER BY created_at DESC,id DESC`,
      [id],
    );
    res.json({ member: { username, joined }, submissions: rows });
  },
);

router.post(
  "/members/detail",
  requireMember,
  memberReadLimiter,
  async (req, res) => {
    const { id } = req.body ?? {};
    if (typeof id !== "string" || id.length > 100) return res.sendStatus(400);
    const {
      rows: [entry],
    } = await pool.query(
      `SELECT id,series,issue,name,email,instagram,credits,story,status,
   created_at AS "createdAt",review_history AS history,files FROM submissions
   WHERE owner_id=$1 AND id::text=$2`,
      [res.locals.member.id, id],
    );
    if (!entry)
      return res.status(404).json({ error: "This submission is unavailable." });
    const { files, ...details } = entry;
    const formats = (files || []).map((key: string) =>
      SUBMISSION_KEY.test(key) ? key.split(".").pop()?.toUpperCase() : null,
    );
    res.json({ entry: { ...details, formats } });
  },
);
router.post(
  "/members/photo",
  requireMember,
  memberReadLimiter,
  async (req, res) => {
    const { id, index, download } = req.body ?? {};
    if (
      typeof id !== "string" ||
      id.length > 100 ||
      !Number.isInteger(index) ||
      index < 0 ||
      index > 99
    )
      return res.sendStatus(400);
    const {
      rows: [row],
    } = await pool.query(
      "SELECT id,name,series,files FROM submissions WHERE owner_id=$1 AND id::text=$2",
      [res.locals.member.id, id],
    );
    const file = row?.files?.[index];
    if (!file || !SUBMISSION_KEY.test(file))
      return res.status(404).json({ error: "Photograph unavailable." });
    const credited = exportNames(row).frames[index];
    const filename = credited.normalize("NFD").replace(/[^A-Za-z0-9_.-]/g, "");
    const url = await getSignedUrl(
      r2,
      new GetObjectCommand({
        Bucket: R2_BUCKET,
        Key: file,
        ResponseCacheControl: "private, no-store",
        ResponseContentDisposition:
          (download ? "attachment" : "inline") +
          '; filename="' +
          filename +
          '"; filename*=UTF-8' +
          "''" +
          encodeURIComponent(credited),
      }),
      { expiresIn: 120 },
    );
    res.json({ url });
  },
);

// A request never confirms whether an address is on file. Only Admin can create
// the one-time code, addressed to the original submission contact.
const requestMessage =
  "If there are unlinked entries, the editor will send a code to the address on file.";
router.post("/members/request", requireMember, byMember, async (req, res) => {
  const email = contactOf(req.body?.email);
  if (!email)
    return res
      .status(400)
      .json({ error: "Enter your original submission email." });
  await pool.query(
    `INSERT INTO submission_claims(id,email)
   SELECT $1,$2 WHERE EXISTS (SELECT 1 FROM submissions WHERE owner_id IS NULL AND lower(btrim(email))=$2)
   ON CONFLICT(email) DO UPDATE SET requested_at=now()
   WHERE submission_claims.requested_at<now()-interval '1 day'`,
    [randomUUID(), email],
  );
  res.json({ message: requestMessage });
});
router.get("/admin/member-claims", requireAdmin, async (_req, res) => {
  const { rows } =
    await pool.query(`SELECT c.id,c.email,c.requested_at AS "requestedAt",c.expires_at AS "expiresAt",count(*)::int AS total
  FROM submission_claims c JOIN submissions s ON s.owner_id IS NULL AND lower(btrim(s.email))=c.email
  WHERE c.requested_at>now()-interval '30 days'
  GROUP BY c.id ORDER BY c.requested_at DESC`);
  res.json({ requests: rows });
});
router.post("/admin/member-claims", requireAdmin, async (req, res) => {
  const { id } = req.body ?? {};
  if (typeof id !== "string") return res.sendStatus(400);
  const code = issueCode();
  const {
    rows: [row],
  } = await pool.query(
    `UPDATE submission_claims c SET code_hash=$2,expires_at=now()+interval '24 hours'
   WHERE c.id=$1 AND c.requested_at>now()-interval '30 days' AND EXISTS(SELECT 1 FROM submissions s WHERE s.owner_id IS NULL AND lower(btrim(s.email))=c.email)
   RETURNING email,expires_at AS "expiresAt"`,
    [id, digest(normalizeCode(code))],
  );
  if (!row)
    return res
      .status(404)
      .json({ error: "This request is no longer pending." });
  res.json({ ...row, code });
});
router.post("/members/claim", requireMember, byMember, async (req, res) => {
  const email = contactOf(req.body?.email),
    code = normalizeCode(req.body?.code);
  if (!code || !email)
    return res
      .status(400)
      .json({ error: "Enter your email and the complete code." });
  const { rows } = await pool.query(
    `WITH proof AS (
   DELETE FROM submission_claims WHERE email=$1 AND code_hash=$2 AND expires_at>now() RETURNING email)
   UPDATE submissions SET owner_id=$3 WHERE owner_id IS NULL AND lower(btrim(email)) IN (SELECT email FROM proof) RETURNING id`,
    [email, digest(code), res.locals.member.id],
  );
  if (!rows.length)
    return res.status(400).json({
      error:
        "Check the address and code. Expired or used codes cannot be reused.",
    });
  res.json({ linked: rows.length });
});
export default router;
