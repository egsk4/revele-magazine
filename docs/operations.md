# RÉVÈLE operational reliability

The public reader remains static and free. The API, database, member sessions,
submission receipts and original photos remain private. The application keeps
its existing access controls, publication visibility rules and submission limits.

## Operational changes
- Website middleware shares concurrent anonymous settings fetches; completed or
  failed settings lookups are not retained in memory. Static HTML and the settings
  lookup are requested concurrently. No account responses are cached.
- Public archive photographs have a one-hour browser cache; fonts have a seven-day
  cache. The reader document remains no-store.
- The mobile masthead no longer overlaps the announcement. Scroll progress is
  scheduled once per animation frame. The hidden legacy count is not requested.
- Two browser photo uploads at a time. Transient failures retry at most twice using
  a fresh temporary upload URL. Completed batches checkpoint in the existing
  encrypted draft. Final submission POSTs are not automatically repeated; the
  client checks the existing receipt during ambiguous outcomes.
- At most three expensive photo verification/copy operations per API process.
  Additional callers receive HTTP 503 and can retry using their retained uploads. The API
  continues enforcing account ownership, validation and atomic receipts; uploads
  remain direct to the cloud bucket. No photo processing occurs on Vercel.
- Cloud storage verification/copy calls have a bounded deadline. Existing shutdown
  and notification worker behavior is unchanged. Durable Discord jobs retain
  their existing retry semantics.
- Every API JSON error has a stable code and generated request ID. Website 404s
  distinguish missing pages from missing features, and an upstream feature
  outage is a 503. Vercel and Render logs carry corresponding references.
- Admin → More → System diagnostics shows aggregate request/error/slow counts,
  Postgres connection pool occupancy, and up to 40 recent failed or slow
  requests for the current process. The underlying in-memory ring retains at
  most 100 events and resets on process restart. It is not a distributed or
  permanent log store. Hosting log retention depends on the hosting plan.
- Logs do not retain raw paths, query strings, request bodies, contact details,
  tokens or object keys. Route groups and correlation IDs suffice for triage.

## Verify and operate
1. Run the web visibility, issue and reliability tests and API diagnostics tests.
2. Deploy the existing Git-backed web and API services, without changing plans.
3. Check the public homepage, reader, and a deliberately nonexistent URL. Check
   /api/healthz and API 404 response. Sign in to Admin and open diagnostics.
4. Check Render p95 request latency, memory, CPU, HTTP error counts, database
   connection occupancy, and Discord backlog. Use the request reference in
   hosting logs. A slow request is 2 seconds or more in process. A client
   disconnect is shown as 499, not an application 500.
5. Use a staging service with a separate test database and bucket for sustained
   concurrency and upload load testing. Do not generate large fake submissions in
   production. Choose scaling/compute upgrades only after measuring limits and
   confirming costs.
