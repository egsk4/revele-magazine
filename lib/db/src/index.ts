import { accountSchema } from "./accounts";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });

export * from "./schema";

// The production database is not migrated by hand, so add any new columns at startup.
// Idempotent: safe to run on every boot.
export async function ensureSchema(): Promise<void> {
  await pool.query(
    `ALTER TABLE submissions
       ADD COLUMN IF NOT EXISTS consent_at timestamptz,
       ADD COLUMN IF NOT EXISTS consent_version text,
       ADD COLUMN IF NOT EXISTS discord_sent_at timestamptz`,
  );
  await pool.query(
    `ALTER TABLE newsletter
       ADD COLUMN IF NOT EXISTS discord_sent timestamptz,
       ADD COLUMN IF NOT EXISTS discord_attempt timestamptz`,
  );
  await pool.query(`CREATE TABLE IF NOT EXISTS discord_jobs (
    id text PRIMARY KEY,
    record_id text NOT NULL,
    action text,
    created_at timestamptz NOT NULL DEFAULT now(),
    due_at timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 0
  )`);
  await pool.query(`ALTER TABLE settings ADD COLUMN IF NOT EXISTS hidden_pages text[] NOT NULL DEFAULT ARRAY['mood']`);
  await pool.query(`ALTER TABLE settings ADD COLUMN IF NOT EXISTS home_picks jsonb NOT NULL DEFAULT '[]'::jsonb`);
  await pool.query(`ALTER TABLE settings
    ADD COLUMN IF NOT EXISTS site jsonb NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0`);
  await pool.query("INSERT INTO settings(id) VALUES ('main') ON CONFLICT DO NOTHING");
  await pool.query(`CREATE TABLE IF NOT EXISTS site_versions (
    revision integer PRIMARY KEY, site jsonb NOT NULL, hidden_pages text[] NOT NULL,
    deadline timestamptz, saved_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS site_images (
    file text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS site_metrics (
    day date NOT NULL, page text NOT NULL, event text NOT NULL, device text NOT NULL,
    total integer NOT NULL DEFAULT 0, PRIMARY KEY(day, page, event, device)
  )`);
  await pool.query("DELETE FROM site_metrics WHERE day <= (now() AT TIME ZONE 'UTC')::date-90");
  await pool.query(accountSchema);
  // Recover only previously attempted, unconfirmed signups, never the full mailing list.
  await pool.query(`INSERT INTO discord_jobs (id, record_id)
    SELECT 'newsletter:'||id::text,id::text FROM newsletter
    WHERE discord_attempt IS NOT NULL AND discord_sent IS NULL
    ON CONFLICT DO NOTHING`);
  // The pre-queue sender did not retain failures. Recover the approved incident
  // window, including submissions accepted during the rolling deployment.
  const recovered = await pool.query(`INSERT INTO discord_jobs(id, record_id, created_at, due_at)
    SELECT 'submission:' || id::text, id::text, consent_at, now()+interval '90 seconds' FROM submissions
    WHERE consent_at >= timestamptz '2026-12-21 18:37:17.725866+00'
      AND consent_at < timestamptz '2026-12-21 18:51:26+00' AND discord_sent_at IS NULL
    ON CONFLICT DO NOTHING`);
  if (recovered.rowCount) console.info("Recovered submission notifications", recovered.rowCount);
}
