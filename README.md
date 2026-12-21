# Révèle magazine

- `artifacts/revele-web` — the website (one static `index.html`) on Vercel. SEO details: `artifacts/revele-web/SEO.md`.
- `artifacts/api-server` — Express API on Render (Neon Postgres, Cloudflare R2, Discord webhooks). `pnpm --filter @workspace/api-server test` runs the unit tests.
- `lib/db` — database schema. New columns are added at API start-up by `ensureSchema()`.

## Environment variables
**Render (API):** `DATABASE_URL` (add `?sslmode=require`), `ADMIN_PASSWORD`, `ADMIN_TOKEN_SECRET` (long random string, different from the password), `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `SUBMISSIONS_WEBHOOK`, `NEWSLETTER_WEBHOOK`, `EDITS_WEBHOOK` (submission details, individual status changes and featured story edits).

**Vercel (web):** `SITE_URL`, `API_BASE`, `GOOGLE_SITE_VERIFICATION` (see SEO.md).

## R2
Add a lifecycle rule that deletes objects under `submissions/` that are older than 7 days and not attached to a submission, or periodically review the bucket: uploads are only checked when a submission is sent.

## Discord delivery

The signup and its notification job commit together. The API stores record IDs, not webhook URLs or email addresses, in `discord_jobs`. The worker retries failed requests while the service is running, respecting Discord’s retry delay and backing off to an hour. A crash after Discord accepts a message but before the receipt is recorded can cause a duplicate.

Use **Admin → Newsletter delivery** to resend a specific subscriber’s alert. An alert already in the queue cannot be added again. Signups from before receipt tracking have no delivery history and may notify again on a repeat signup. Startup recovers only previously attempted signups without a receipt.

Render deployment is manual. Deploy the merged main branch to apply API updates.
