# Révèle magazine

- `artifacts/revele-web` — the website (one static `index.html`) on Vercel. SEO details: `artifacts/revele-web/SEO.md`.
- `artifacts/api-server` — Express API on Render (Neon Postgres, Cloudflare R2, Discord webhooks). `pnpm --filter @workspace/api-server test` runs the unit tests.
- `lib/db` — database schema. New columns are added at API start-up by `ensureSchema()`.

## Environment variables
For production and verification steps see [Security and access](SECURITY.md).

On Render, configure `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `SUBMISSIONS_WEBHOOK` and `EDITS_WEBHOOK`. Use `ADMIN_PASSWORD` to initialize an empty editorial account once. Change the password in Admin and remove that variable after verifying access. Changing it later does not reset the account. The newsletter is paused unless `NEWSLETTER_ENABLED=true` is explicitly set and uses `NEWSLETTER_WEBHOOK`.

On Vercel, see SEO.md for `SITE_URL`, `API_BASE` and `GOOGLE_SITE_VERIFICATION`. Keep database, object storage and webhook credentials on the API service.

## R2

Keep the bucket private. Accepted photos, previous originals and temporary uploads share the `submissions/` prefix. A blanket deletion rule could destroy published or submitted images. Only remove an orphan after checking current submission, feature and active upload references and keeping a verified backup.

## Discord delivery

Each submission and its notification job commit together. The API stores record IDs, not webhook URLs or email addresses, in `discord_jobs`. The worker retries failed requests while the service is running, respecting Discord’s retry delay and backing off to an hour. A crash after Discord accepts a message but before the receipt is recorded can cause a duplicate.

Open **Admin → Discord** to see submission receipts, queued alerts and the next retry time. A missing receipt on an older submission does not prove that the alert failed. Queueing it manually can duplicate a message. The server prevents retries during cooldowns or after confirmation.

## Editorial tools

**Inbox** supports search with /, review filters, star ratings, notes, bulk status changes, and CSV export. Open a submission and use the arrow keys to step through entries. Open a photo and pin it to compare with other frames. Use **Settings** for the deadline and the visibility of Mood, About and Press. Visibility controls navigation, routing and the sitemap. The static HTML still contains the hidden material, so do not use these settings for confidential content.

The newsletter form is paused. The backend and existing subscriber records are retained. Run `node --test scripts/visibility.test.mjs` from `artifacts/revele-web` to check routing and sitemap behavior.

Render deployment is manual. Deploy the merged main branch to apply API updates.

### Homepage selection

Under **Admin → Featured → Homepage photos**, choose up to five individual photographs from published, credited series. Select a series to browse its images, then use **Earlier**, **Later** and **Remove** to edit the order. **Save selection** updates the homepage. Saving an empty list hides the gallery. Use JPG, PNG or WebP for the web.

Unsaved picks stay in memory while switching Admin tabs. Save before reloading the page or signing out. Removing an image, unpublishing or deleting its series, or removing its credit clears the affected picks. To feature the photos again, select them again after publishing.

The API stores the story ID and image key for each selection in `settings.home_picks`. The public gallery checks publication and current credits before signing image URLs. The selection is independent of submission ratings.

Deploy the API on Render when merging picker updates. The API adds the column on startup. Verify that `GET /api/home-picks` returns HTTP 200 with a `photos` array and that **Admin → Featured** shows the picker. An empty array is valid. A 404 on this route can mean Render is still running an older revision.

### Print edition: Peecho
Issue 01 is publication 2549464. Admin → Print controls the storefront visibility and displays consent-based preview/checkout clicks (30 days). Direct links already shared remain active when the storefront is hidden. The isolated preview page loads Peecho's official scripts with a sandbox-specific CSP; a direct hosted checkout link remains available. The print edition is priced at €20 at launch; changes to pricing, product, refunds and payouts are managed in the Peecho publisher dashboard.

For live order synchronization, set `PEECHO_MERCHANT_API_KEY` and `PEECHO_SECRET_KEY` in the Render API environment (never in Vercel, source control or browser code). Register `https://revele-magazine.onrender.com/api/print-webhook` in Peecho's webhook settings. The callback verifies the documented SHA-256 signature and looks up authoritative order details via Peecho v3, retaining only matching publication ID order status, copies and dates. No addresses, emails, API credentials or payment details are retained. Test webhook delivery with an actual approved order; use the admin order ID lookup to import historical orders. The resulting counts cover synced orders, not all Peecho sales. Full revenue and payout reporting remain in Peecho.


### Contributor publication email
Admin → Packs → Compose email opens a private composer. Select or verify the recipient, edit the subject/body, preview, and explicitly confirm sending. The server signs a seven-day link to one private ZIP; files and recipients must never be committed to Git. An accepted Zoho response is logged as provider acceptance, not inbox delivery. Failed or uncertain requests remain in the history; check Zoho Sent before resending an uncertain email.

To connect Zoho, create a server-side or self-client OAuth application with scope `ZohoMail.messages.CREATE` (and `ZohoMail.accounts.READ` only if needed for looking up the mail account ID). Authorize the mailbox and store these values in the existing Render service's environment, not in the repo: `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `ZOHO_MAIL_ACCOUNT_ID`, `ZOHO_MAIL_FROM`, and `ZOHO_MAIL_REGION` (default `us`, select the mailbox's actual data center). Without them, the composer and file storage work but sending stays disabled. See https://www.zoho.com/mail/help/api/using-oauth-2.html and https://www.zoho.com/mail/help/api/post-send-an-email.html.
Upload the corrected ZIP for each contributor once in the composer, then send directly without downloading or attaching files again. Use the corrected issue revision only. Never make the R2 bucket public. Deploy the updated API manually on Render.

#### Safe test delivery
Set the private `CONTRIBUTOR_TEST_EMAIL` environment variable to the editor's test inbox. The authenticated Test email composer uses only that configured destination, never a contributor address or pack, and records a separate test-only history. It cannot update contributor delivery records. Live contributor sending stays locked unless `CONTRIBUTOR_DELIVERY_ENABLED=true` is explicitly configured after testing. Zoho authorization is required for both modes.
