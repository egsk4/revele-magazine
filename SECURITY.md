# Révèle security and access

## Owner checklist

1. After the first deployment, sign in to **Admin → Today → Admin password** using the existing password. Choose a unique password of 12–128 characters. This signs all editors out. Sign back in before retiring the bootstrap variable on Render. Changing the Render variable will not reset an existing password.
2. Under **Today → Two-step sign-in**, enter the current password and add the displayed setup key to a time-based authenticator. Save the one-use backup key separately. Confirm with a six-digit code within ten minutes. Enrollment signs all editors out. Use a fresh code at the next login. If the phone is lost, use the password and backup key together. This disables the factor, revokes previous sessions and lets you enroll again.
3. This release retains one editorial identity. Keep that login private. A photographer cannot promote their account. Before granting additional people editorial privileges, introduce individual staff identities with scoped permissions and attribution.
4. Replace any webhook shared outside the secret manager in Discord and update its corresponding variable on Render. Verify delivery to a private channel and revoke the old credentials. Keep submission, editorial and newsletter destinations separate. Never paste secret values into an issue, a screenshot or a build log.
5. Check provider access and backups with the hosting owners. Confirm Neon restore history and R2 recovery for originals. Restore to an isolated database and bucket, with outbound notifications disabled, before relying on backups. Use separate migration and runtime roles when provisioning a deployment that supports offline migrations. The API currently applies additive schema changes on startup.

## Access and data rules

| User | Access | Restrictions |
| --- | --- | --- |
| Visitor | Public settings, open call information, published features, credited selections and public editorial assets | No private status lookup by email. No editor or member permissions. |
| Photographer | Own submissions, public status history, credits, original photos, account settings and recovery | Account creation cannot set a role. A matching email alone never grants access. Linking older work requires a code delivered by an editor to the original address. Internal notes and ratings are excluded. |
| Editor | Review, exports, website settings, publication, private delivery status, linking codes and account security | All editorial actions except initial login require a live editor session. Two-step login is optional until the owner enrolls. |

A session expires after 30 minutes of inactivity. Absolute limits are two hours for editors and 30 days for photographers. The first-party member cookie is Secure, HttpOnly and SameSite=Lax. Editor tokens stay in page memory. Each service checks revocation and expiry in PostgreSQL. Save drafts before leaving a device.

PostgreSQL holds usernames, salted password hashes, hashed recovery and session credentials, contact details, credits, stories, photo references, consent, review records and aggregate counters. The optional editor authenticator seed is encrypted separately under a password-derived key. Pairing expires in ten minutes. One-time claim codes last 24 hours. Older linking requests drop out of the queue after 30 days. Expired database records are cleaned during startup. Access expiry and deletion are separate events.

The site uses Vercel for pages and the first-party account proxy, Render for the API, Neon for PostgreSQL and Cloudflare R2 for photographs. Browser uploads go directly to R2 with five-minute, signed upload URLs. Ownership records last 24 hours. On submission, the API checks the object size, content type, extension and file signature before copying the verified version to a new private key. File headers alone cannot prove a file is harmless. Member photo links expire after two minutes. Keep signed URLs private, since anyone holding one can use it until expiry. Treat editorial site images as public.

Discord alerts may contain contact details, series text and credits. Restrict those channels and separately manage deletion of copies there, in local exports and in backups. Do not store originals or secrets in the public site directory. Public page visibility settings are presentation controls. For deletion requests verify ownership, check the published issue and applicable retention obligations, and follow the privacy policy. There is no automatic 30-day deletion of photographs.

## What to check before each release

| Area | Control and evidence | Remaining work |
| --- | --- | --- |
| Account and editorial access | Password and authenticator checks, single-use recovery, idle expiry and revocation tests | Enroll the owner and review hosting account MFA, administrator list and dormant accounts. |
| Submissions and uploads | Server-side owner and open-call checks, file constraints, conditional copy and single-use upload tests | Check the real R2 access policy and lifecycle. The test suite uses simulated storage. |
| Public output and browser requests | Escaping, public field restrictions, same-origin proxy, restrictive script policy and header tests | Recheck deployed headers and browser behavior after changing domains or external embeds. |
| API operations | Limits per account and address, bounded hashing work, request status logging and Discord delivery receipts | Limit counters are local to each process. Use shared counters for multiple replicas. Monitor repeated denials, server errors and notification delays. |
| Credentials and private data | Lockfile audit, redacted secret scan, parameterized database access and verified external database TLS | Check provider grants, retention, encryption at rest, restore readiness, recipients and international transfers with the responsible owners. |

The applicable privacy rules depend on the magazine's operations and the people whose information it processes. Review the policy and processor agreements for the relevant jurisdictions. These engineering checks do not certify legal compliance or constitute an independent penetration test.

## Reproduce locally

Use the repository's Node and pnpm toolchain. Integration tests create an ephemeral local database, temporary credentials and simulated storage and notification services. No production environment file is required.

```sh
CI=true pnpm install --frozen-lockfile
pnpm peers check
pnpm audit
pnpm run build
node --test artifacts/api-server/test/*.test.ts artifacts/revele-web/scripts/*.test.mjs
node artifacts/api-server/test/access.cjs
gitleaks git . --log-opts=HEAD --redact=100
gitleaks dir artifacts/revele-web/dist/public --redact=100
```

After deployment check the public pages, signed-out account screen, security headers and API health. Exercise writes on an isolated fixture. Avoid using real photographer data in test accounts. If a release needs a rollback, preserve the account tables and use a release that enforces the same password and two-step requirements.
