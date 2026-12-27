# Révèle • Free-tier migration review

This is a proposed change set based on 28ec0e0. No live deployment, DNS changes, bucket rules, account changes, backups or deletions have been performed.

## Where to save money first

| Component | Decision | Reason |
| --- | --- | --- |
| Render API | Keep the single free instance for now | Free provides 750 instance hours per workspace each month. A 31-day month has 744 hours. Idle shutdown, restarts and platform limits still apply. |
| Neon Postgres | Keep existing data in place and stop unnecessary queries | Free advertises 100 CU-hours per project monthly. At 0.25 CU continuously, a 30-day month needs 180 CU-hours. This is an example, not measured consumption. |
| R2 Standard | Keep the private bucket and check actual usage first | Free includes 10 GB-month per account. 52 series at 10 images and 20 MB per image would be 10.4 GB before other assets. That example is not a measurement. |
| Website | Keep Vercel available for rollback. Stage Cloudflare Workers with Static Assets if Vercel eligibility, cost or limits warrant a move | Free Workers have 100,000 dynamic requests per day and 10 ms CPU per invocation. Static asset requests served directly are free. Do not move photo processing or the Express API into that budget. |
| Account providers | Retain the current sign-in pending separate approval | No authentication provider migration is needed to reduce storage or idle compute. Email delivery and provider configuration are separate decisions. |

Sources are [Render](https://render.com/docs/free), [Neon](https://neon.com/pricing), [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/). Confirm plan eligibility and current usage before switching. Nothing here imposes a hard spending cap.

## Safe rollout after approval

1. Confirm the current branch, domain ownership, TLS, R2 Standard billing and Neon usage. Check Vercel plan eligibility. Keep the public call closed during verification. Record DNS for rollback and preserve all mail records.
2. Back up the database and bucket to an independent encrypted location. On a trusted operator computer, provision a read-only rclone remote, a least-privilege PostgreSQL service with verified TLS, matching PostgreSQL utilities, and a mounted encrypted archive. Create an empty .revele-archive marker on that volume. Set RCLONE_SOURCE to the read-only remote and bucket, PGSERVICE to the service name and ARCHIVE_ROOT to the absolute mount folder. Run scripts/archive-backup.sh during a quiet window. The script never deletes remote files. It copies immutable object names once and creates timestamped database dumps. The database contains private account data and keys. Keep it separate from browser data. A check of file sizes or a dump listing does not establish recoverability. Restore into an isolated database and bucket, with outbound hooks disabled, before relying on the backup. Maintain a separate retention and privacy deletion policy for backups.
3. Test the API in isolation first. Roll out the API before the new site. Startup adds series_receipts and photographers.draft_key. No existing photo is moved. Keep the database additions across rollback. New clients need the draft and receipt endpoints. Return to the previous frontend first if a rollback is needed.
4. In Admin → Today → Storage & delivery, request the inventory. The R2 credential needs list permission on the one bucket. The response contains aggregates only, cached five minutes, limited to 100 pages and 25 seconds. Database size covers the current database only. The bucket total excludes incomplete multipart uploads and other buckets. Legacy unclaimed uploads may be mixed into submissions/. Compare with provider dashboards and set provider billing alerts. A point-in-time snapshot is not GB-month billing.
5. If a health monitor is in use, use /api/healthz for API availability. This endpoint performs no database query. Monitor genuine service health. Do not treat a ping as guaranteed uptime. New work calls Discord immediately. A worker checks for outstanding work at startup, after sends and at scheduled retry times, with a two-hour fallback when empty. The API must run for retries. A confirmed external delivery followed by a server crash can still cause a duplicated Discord message.
6. After verifying the new upload and acceptance flow, consider a two-day expiration rule ONLY for incoming/ in the correct bucket. Temporary ownership expires after 24 hours. Accepted originals use submissions/ and must be retained. Never apply a deletion rule to submissions/, featured/, site/ or the entire bucket. Review legacy objects against both submission and publication references separately. The patch does not activate deletion.
7. For an optional Cloudflare cutover, build the web project from the workspace, then run Wrangler from artifacts/revele-web using wrangler.jsonc. The example has no live routes and disables workers.dev and preview URLs. Set SITE_URL to the exact staging origin, API_BASE to a dedicated staging API and configure staging CORS. The browser API constant in public/assets/revele.js and CSP hosts in middleware.js, public/_headers and vercel.json must also match any alternate API. Do not run write tests against production. Keep database, R2 and webhook secrets off the Worker.
8. Confirm the origin, apex redirect, member cookie, signup and recovery, metadata, sitemap, photo downloads and server CPU on a controlled staging domain. For production keep the canonical www host unchanged, route both hostnames only after verification and preserve the existing Vercel deployment. If a check fails, restore the previous DNS or Worker routes. Monitor 5xx, delivery delays and account errors. The alternative Worker does not by itself change a hosting bill.

## Behavior and limitations

Drafts are encrypted in local browser storage with a per-account key obtained through authentication. Text is recoverable after successful checkpointing on the same device. Clearing site data removes it. Files that never completed a PUT must be selected again. Completed slots are reused for up to 23 hours. Consent must be reviewed again after restore. Storage denial currently blocks submission to prevent an untracked retry. If blocked, preserve text before clearing browser data. Full background transfers, cross-device draft sync and offline first launch are not supported. Browser privacy masking is best effort.

A new client uses the same intent ID to recover after a lost response. Legacy clients without an ID remain compatible but cannot gain those retry guarantees. A new draft ID represents a separate submission. Storage review, account activity and site views can still consume compute. No guarantee of zero cost is possible without provider usage and spending controls.

## Reproduce the checks

Run these in an isolated checkout. The API harness uses PGlite and simulated R2 and Discord. Dry-run packaging requires no Cloudflare credentials.

```sh
CI=true pnpm install --frozen-lockfile
pnpm run build
node --test artifacts/api-server/test/*.test.ts artifacts/revele-web/scripts/*.test.mjs
node artifacts/api-server/test/access.cjs
cd artifacts/revele-web
npx --yes wrangler@4.177.0 deploy --dry-run
```

For a mobile check use a private test call and six sample photos. Interrupt PUT 3, reload and verify two retained photos. Select only the other four. Replace the post-commit response with HTTP 503 at the fixture, then check for exactly one series and one queued job. Verify that another account cannot fetch its receipt or restore its draft. Check the actual phone switcher snapshot separately.
