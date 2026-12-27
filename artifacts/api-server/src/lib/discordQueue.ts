import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import {
  postDiscord,
  submissionEmbed,
  type SubmissionAlert,
} from "./discordWebhook";

// Persist record IDs only. Resolve subscriber addresses at delivery so a removed
// subscription can't be replayed from a stored Discord payload.
type Job = {
  id: string;
  record_id: string;
  action: string | null;
  created_at: Date;
  attempts: number;
};

async function deliver(id: string | null = null) {
  // Lease a job in one statement. Another process may reclaim it after a crash.
  const {
    rows: [job],
  } = await pool.query<Job>(
    `
    UPDATE discord_jobs SET due_at=now()+interval '1 minute', attempts=attempts+1
    WHERE id=(SELECT id FROM discord_jobs
      WHERE due_at <= now() AND ($1::text IS NULL OR id=$1)
      ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING *`,
    [id],
  );
  if (!job) return "idle";

  const channel = job.id.startsWith("submission:")
    ? "submissions"
    : job.action !== null
      ? "edits"
      : "newsletter";
  const submission =
    channel === "submissions"
      ? (
          await pool.query<SubmissionAlert>(
            `SELECT id,name,email,series,instagram,issue,credits,story,files,consent_version,consent_at
       FROM submissions WHERE id=$1 AND discord_sent_at IS NULL AND consent_at IS NOT NULL`,
            [job.record_id],
          )
        ).rows[0]
      : undefined;
  const subscriber =
    channel === "newsletter"
      ? (
          await pool.query<{ email: string }>(
            "SELECT email FROM newsletter WHERE id=$1",
            [job.record_id],
          )
        ).rows[0]
      : undefined;
  if (
    (channel === "submissions" && !submission) ||
    (channel === "newsletter" && !subscriber)
  ) {
    await pool.query("DELETE FROM discord_jobs WHERE id=$1", [job.id]);
    return "removed";
  }

  const result = submission
    ? await postDiscord(
        process.env.SUBMISSIONS_WEBHOOK,
        submissionEmbed(submission),
      )
    : await postDiscord(
        subscriber ? process.env.NEWSLETTER_WEBHOOK : process.env.EDITS_WEBHOOK,
        {
          title: job.action ?? "New newsletter subscriber",
          fields: [
            {
              name: subscriber ? "Email" : "Record",
              value: subscriber?.email ?? job.record_id,
            },
          ],
          color: 0xc8a06a,
          timestamp: job.created_at.toISOString(),
        },
      );
  if (result.ok) {
    if (submission) {
      await pool.query(
        `WITH done AS (DELETE FROM discord_jobs WHERE id=$1 RETURNING record_id)
         UPDATE submissions SET discord_sent_at=now()
         WHERE id::text IN (SELECT record_id FROM done)`,
        [job.id],
      );
    } else if (channel === "edits") {
      await pool.query("DELETE FROM discord_jobs WHERE id=$1", [job.id]);
    } else {
      await pool.query(
        `WITH done AS (DELETE FROM discord_jobs WHERE id=$1 RETURNING record_id)
        UPDATE newsletter SET discord_sent=now(), discord_attempt=NULL
        WHERE id::text IN (SELECT record_id FROM done)`,
        [job.id],
      );
    }
    console.info("Discord delivery confirmed", {
      channel,
      attempts: job.attempts,
    });
    return "sent";
  }
  const delay = Math.max(
    result.retryAfter,
    Math.min(3600, 60 * 2 ** Math.min(6, job.attempts - 1)),
  );
  await pool.query(
    "UPDATE discord_jobs SET due_at=now()+$2::double precision*interval '1 second' WHERE id=$1",
    [job.id, delay],
  );
  console.warn("Discord notification deferred", { channel, seconds: delay });
  return "queued";
}

export function dispatchSubmission(jobId: string) {
  void dispatch(jobId).catch(() =>
    console.error("Submission notification deferred"),
  );
}

export async function notifyEdit(action: string, recordId: string) {
  try {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO discord_jobs(id, record_id, action) VALUES ($1,$2,$3)",
      [id, recordId, action],
    );
    return (await dispatch(id)) === "sent";
  } catch {
    console.error("Could not confirm editorial notification");
    return false;
  }
}

// One statement commits the subscription and its notification together.
// A repeat request cannot create two jobs or resend a confirmed signup.
export async function registerSubscriber(email: string) {
  const {
    rows: [job],
  } = await pool.query<{ id: string }>(
    `
    WITH signup AS (
      INSERT INTO newsletter(id,email) VALUES ($1,$2)
      ON CONFLICT(email) DO UPDATE SET email=excluded.email
      WHERE newsletter.discord_sent IS NULL
      RETURNING id
    )
    INSERT INTO discord_jobs(id,record_id)
    SELECT 'newsletter:'||id::text,id::text FROM signup
    ON CONFLICT DO NOTHING RETURNING id`,
    [randomUUID(), email],
  );
  if (job)
    void dispatch(job.id).catch(() =>
      console.error("Newsletter delivery deferred"),
    );
}

export async function resendSubscriber(email: string) {
  const {
    rows: [job],
  } = await pool.query<{ id: string }>(
    `
    INSERT INTO discord_jobs (id,record_id)
    SELECT 'newsletter:'||id::text,id::text FROM newsletter WHERE email=$1
    ON CONFLICT DO NOTHING RETURNING id`,
    [email],
  );
  return job ? dispatch(job.id) : null;
}

// Normal writes deliver immediately. Reschedule on every local enqueue,
// even when delivery throws. The watchdog covers other processes or a lost wakeup.
let timer: NodeJS.Timeout | undefined;
let next = Infinity,
  running = false,
  started = false;
function schedule(delay: number) {
  if (!started || Date.now() + delay >= next) return;
  clearTimeout(timer);
  next = Date.now() + delay;
  timer = setTimeout(tick, delay).unref();
}
async function dispatch(id: string) {
  try {
    return await deliver(id);
  } finally {
    schedule(15000);
  }
}
async function tick() {
  next = Infinity;
  if (running) {
    schedule(15000);
    return;
  }
  running = true;
  try {
    if ((await deliver()) !== "idle") {
      schedule(15000);
      return;
    }
    const {
      rows: [row],
    } = await pool.query(
      "SELECT extract(epoch from (min(due_at)-now()))*1000 AS ms FROM discord_jobs",
    );
    const watchdog = 2 * 3600000;
    schedule(
      row.ms == null
        ? watchdog
        : Math.min(watchdog, Math.max(1000, Math.ceil(Number(row.ms)))),
    );
  } catch {
    console.error("Discord queue processing failed");
    schedule(60000);
  } finally {
    running = false;
  }
}
export function startDiscordQueue() {
  if (started) return;
  started = true;
  schedule(0);
}
