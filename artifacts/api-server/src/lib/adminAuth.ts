import { pool } from "@workspace/db";
import { checkPassword, digest, encodePassword, token } from "./memberAuth";

// One-time migration. An existing database always takes precedence over a
// deployment variable, including after a password change or a redeploy.
export async function initializeAdmin() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS editorial_account (
      id smallint PRIMARY KEY CHECK(id=1), password_hash text NOT NULL,
      revision integer NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS editorial_sessions (
      digest text PRIMARY KEY, revision integer NOT NULL,
      expires_at timestamptz NOT NULL DEFAULT now()+interval '2 hours'
    );
    ALTER TABLE editorial_account
      ADD COLUMN IF NOT EXISTS factor text,
      ADD COLUMN IF NOT EXISTS recovery_digest text,
      ADD COLUMN IF NOT EXISTS last_step bigint;
    ALTER TABLE editorial_sessions
      ADD COLUMN IF NOT EXISTS setup_factor text,
      ADD COLUMN IF NOT EXISTS setup_digest text,
      ADD COLUMN IF NOT EXISTS setup_until timestamptz;
    ALTER TABLE editorial_sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
    DELETE FROM editorial_sessions WHERE expires_at<=now() OR last_seen_at<=now()-interval '30 minutes';
  `);
  const existing = await pool.query(
    "SELECT 1 FROM editorial_account WHERE id=1",
  );
  if (!existing.rows.length) {
    const password = process.env.ADMIN_PASSWORD;
    if (!password) throw Error("Missing first-run editorial credential");
    const hash = await encodePassword(password);
    if (!(await checkPassword(password, hash)))
      throw Error("Credential initialization failed");
    await pool.query(
      "INSERT INTO editorial_account(id,password_hash) VALUES(1,$1) ON CONFLICT(id) DO NOTHING",
      [hash],
    );
  }
  delete process.env.ADMIN_PASSWORD;
}

export async function confirmAdmin(password: unknown) {
  if (typeof password !== "string" || !password || password.length > 4096)
    return null;
  const {
    rows: [record],
  } = await pool.query(
    "SELECT password_hash,revision,factor,recovery_digest FROM editorial_account WHERE id=1",
  );
  return record && (await checkPassword(password, record.password_hash))
    ? record
    : null;
}

// Require a fresh authenticator time step even when two sign-ins race.
export async function createAdminSession(
  revision: number,
  step: number | null,
) {
  const raw = token();
  const { rows } = await pool.query(
    `WITH valid AS (
      UPDATE editorial_account SET last_step=$3
      WHERE id=1 AND revision=$1 AND (
        (factor IS NULL AND $3::bigint IS NULL) OR
        (factor IS NOT NULL AND $3::bigint IS NOT NULL AND last_step<$3))
      RETURNING revision)
    INSERT INTO editorial_sessions(digest,revision) SELECT $2,revision FROM valid RETURNING revision`,
    [revision, digest(raw), step],
  );
  return rows.length ? raw : null;
}

export async function rotateAdmin(
  record: {
    revision: number;
    password_hash: string;
    factor: string | null;
    recovery_digest: string | null;
  },
  step: number | null,
) {
  const { rows } = await pool.query(
    `WITH changed AS (
    UPDATE editorial_account SET password_hash=$1, factor=$3, recovery_digest=$4, last_step=$5, revision=revision+1
    WHERE id=1 AND revision=$2 AND (factor IS NULL OR $5::bigint IS NULL OR last_step<$5)
    RETURNING revision),
    revoked AS (DELETE FROM editorial_sessions WHERE revision < (SELECT revision FROM changed))
    SELECT revision FROM changed`,
    [
      record.password_hash,
      record.revision,
      record.factor,
      record.recovery_digest,
      step,
    ],
  );
  return !!rows.length;
}
