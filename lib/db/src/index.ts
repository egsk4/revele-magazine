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
       ADD COLUMN IF NOT EXISTS consent_version text`,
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
  // Recover only previously attempted, unconfirmed signups, never the full mailing list.
  await pool.query(`INSERT INTO discord_jobs (id, record_id)
    SELECT 'newsletter:'||id::text,id::text FROM newsletter
    WHERE discord_attempt IS NOT NULL AND discord_sent IS NULL
    ON CONFLICT DO NOTHING`);
}
