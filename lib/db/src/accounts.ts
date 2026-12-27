// Additive rollout: older entries have no owner until the photographer proves
// access to the address on file. Never infer ownership from typed contact data.
export const accountSchema = `
CREATE TABLE IF NOT EXISTS photographers(
 id text PRIMARY KEY,
 username text UNIQUE NOT NULL,
 password_hash text NOT NULL,
 recovery_hash text NOT NULL,
 auth_epoch integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS series_receipts(
 owner_id text NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
 intent uuid NOT NULL,
 submission_id text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,intent)
);
ALTER TABLE photographers ADD COLUMN IF NOT EXISTS draft_key text;
CREATE TABLE IF NOT EXISTS photographer_sessions(
 digest text PRIMARY KEY,
 auth_epoch integer NOT NULL DEFAULT 0,
 owner_id text NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE INDEX IF NOT EXISTS photographer_sessions_owner ON photographer_sessions(owner_id);
CREATE TABLE IF NOT EXISTS photographer_uploads(
 object_key text PRIMARY KEY,
 owner_id text NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours'
);
CREATE INDEX IF NOT EXISTS photographer_uploads_owner ON photographer_uploads(owner_id);
CREATE TABLE IF NOT EXISTS submission_claims(
 id text PRIMARY KEY,
 email text NOT NULL UNIQUE,
 requested_at timestamptz NOT NULL DEFAULT now(),
 code_hash text,
 expires_at timestamptz
);
ALTER TABLE submissions
 ADD COLUMN IF NOT EXISTS owner_id text REFERENCES photographers(id),
 ADD COLUMN IF NOT EXISTS review_history jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS submissions_owner_date ON submissions(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS submissions_unclaimed_contact ON submissions(lower(btrim(email))) WHERE owner_id IS NULL;
ALTER TABLE photographer_sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
DELETE FROM photographer_sessions WHERE expires_at<=now() OR last_seen_at<=now()-interval '30 minutes';
DELETE FROM photographer_uploads WHERE expires_at<=now();
DELETE FROM submission_claims WHERE requested_at<now()-interval '30 days' AND COALESCE(expires_at,now())<=now();
`;
