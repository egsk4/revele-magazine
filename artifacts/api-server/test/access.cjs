// Local-only integration check. Use an ephemeral PostgreSQL database, real API routes,
// temporary storage stubs and fake notifications. No deployed credentials or accounts.
const assert = require("node:assert/strict"),
  { PGlite } = require("@electric-sql/pglite");
const base = require("node:path").resolve(__dirname, ".."),
  req = require("node:module").createRequire(base + "/package.json");
const { drizzle } = req("drizzle-orm/pglite");
(async () => {
  const pg = new PGlite();
  global.pg = pg;
  global.db = drizzle(pg);
  await pg.exec(`CREATE TABLE settings(id text primary key,hidden_pages text[] default ARRAY['mood'],deadline timestamptz,site jsonb NOT NULL default '{}',revision int NOT NULL default 0,home_picks jsonb default '[]');
INSERT INTO settings(id) VALUES('main');
CREATE TABLE submissions(id text PRIMARY KEY, name text,email text, instagram text, series text, credits text, story text, issue text, status text, notes text, is_read boolean, files text[],created_at timestamptz default now(),updated_at timestamptz default now(),rating integer,consent_at timestamptz,consent_version text,discord_sent_at timestamptz);
CREATE TABLE discord_jobs(id text PRIMARY KEY,record_id text);
INSERT INTO submissions(id,email,series,name,status,issue,credits,story,files,notes,rating) VALUES('legacy','Artist@example.org','Night Studies','Example artist','shortlist','Issue 01 — The First Gaze','Studio collective','Late reflections in the city.',ARRAY['submissions/11111111-1111-1111-1111-111111111111.jpg'],'INTERNAL-ONLY',5);`);
  const migration = (await import(base + "/../../lib/db/src/accounts.ts"))
    .accountSchema;
  await pg.exec(migration);
  await pg.exec(migration);
  const adminPassword = require("node:crypto").randomUUID();
  process.env.NODE_ENV = "production";
  process.env.ADMIN_PASSWORD = adminPassword;
  delete process.env.NEWSLETTER_ENABLED;
  const fs = require("node:fs");
  const tmp = fs.mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "revele-"),
  );
  process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
  process.env.R2_ACCOUNT_ID = "fixture";
  process.env.R2_BUCKET_NAME = "test";
  process.env.R2_ACCESS_KEY_ID = "local";
  process.env.R2_SECRET_ACCESS_KEY = "local";
  await req("esbuild").build({
    absWorkingDir: base,
    stdin: {
      resolveDir: base + "/src",
      contents: `import app from './app';
import { r2 } from './lib/r2';
export {initializeAdmin} from './lib/adminAuth';
r2.send=async (command)=>{
 if(command.input.MaxKeys)return command.input.ContinuationToken?
  {Contents:[{Key:"submissions/example.jpg",Size:301}],IsTruncated:false}:
  {Contents:[{Key:"incoming/temp.jpg",Size:99,LastModified:new Date(0)}],IsTruncated:true,NextContinuationToken:"next"};
 const preview=command.input.Range;
 if(preview)return {ETag:'"fixture-etag"',ContentLength:32,ContentRange:'bytes 0-31/2500', ContentType:"image/jpeg", Body:{transformToByteArray:async()=> Buffer.from(global.invalidHeader?"1234567890123456":"ffd8ff"+"00".repeat(29),global.invalidHeader?"utf8":"hex")}};
 if(command.input.CopySource)await new Promise(resolve=>setTimeout(resolve,30));
 if(command.input.CopySource)global.copies=(global.copies||0)+1;
 if(command.input.CopySource)return {CopyObjectResult:{ETag:'"copied"'}};
 return {};
};
export const server=app;`,
    },
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "node22",
    outfile: tmp + "/app.cjs",
    plugins: [
      {
        name: "test-services",
        setup(b) {
          b.onResolve({ filter: /^@workspace\/db$/ }, () => ({
            path: "mock",
            namespace: "mock",
          }));
          b.onResolve({ filter: /discordQueue$/ }, () => ({
            path: "mock",
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents:
              'export const db=global.db;export const pool={query:(q,args)=>typeof q==="string"&&q.includes("CREATE TABLE IF NOT EXISTS editorial_account")?global.pg.exec(q):global.pg.query(q,args)};export const dispatchSubmission=()=>{};export const resendSubscriber=()=>{};export const registerSubscriber=()=>{};export const notifyEdit=async()=>true;',
          }));
          b.onResolve({ filter: /^@workspace\/db\/schema$/ }, () => ({
            path: base + "/../../lib/db/src/schema/index.ts",
          }));
          b.onResolve(
            {
              filter:
                /^(pino|pino-http|express|cors|express-rate-limit|drizzle-orm|@aws-sdk\/.+|yazl)$/,
            },
            (args) => ({ path: req.resolve(args.path), external: true }),
          );
        },
      },
    ],
  });
  const { server, initializeAdmin } = require(tmp + "/app.cjs");
  await initializeAdmin();
  await initializeAdmin();
  assert.ok(!process.env.ADMIN_PASSWORD);
  const stored = (await pg.query("SELECT password_hash FROM editorial_account"))
    .rows[0];
  assert.match(stored.password_hash, /^s1\./);
  await pg.exec("UPDATE settings SET revision=7 WHERE id='main'");
  const http = server.listen(0, "127.0.0.1");
  await new Promise((r) => http.once("listening", r));
  const origin = "http://127.0.0.1:" + http.address().port;
  let admin =
    "Bearer " +
    (await call("admin/login", 200, { password: adminPassword })).token;
  async function call(path, status, body = {}, auth = "", method = "POST") {
    const r = await fetch(origin + "/api/" + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: auth },
      body:
        method === "POST" || method === "PATCH"
          ? JSON.stringify(body)
          : undefined,
    });
    assert.equal(
      r.status,
      status,
      path + " got " + r.status + " expected " + status,
    );
    const data = await r.json();
    return data;
  }
  try {
    if (process.env.READER_LOAD === "1")
      return await require("./reader-load.cjs")(pg, origin, admin);
    for (let i = 0; i < 301; i++) {
      await call("count", i < 300 ? 200 : 429, {}, "", "GET");
    }
    assert.equal((await call("settings", 200, {}, "", "GET")).revision, 7);
    await call("home-picks", 200, {}, "", "GET");
    console.log("PASS saturated count budget does not block settings or picks");
    const a = { username: "Artist_one", password: "test password for one" },
      b = { username: "Artist_two", password: "test password for two" };
    const cors = await fetch(origin + "/api/healthz", {
      headers: { Origin: "https://example.vercel.app" },
    });
    assert.equal(cors.status, 403);
    const good = await fetch(origin + "/api/healthz", {
      headers: { Origin: "https://www.revelemagazine.com" },
    });
    assert.equal(good.status, 200);
    assert.equal(
      good.headers.get("access-control-allow-origin"),
      "https://www.revelemagazine.com",
    );
    assert.ok(good.headers.get("content-security-policy"));
    assert.equal(good.headers.get("x-powered-by"), null);
    await call("newsletter", 410, { email: "fixture@example.org" });
    await call("members/login", 400, { username: { constructor: "bad" } });
    await call("admin/unknown", 401);
    await call("admin/subs", 401, {}, admin + "abc", "GET");
    await call("admin/subs", 401, {}, "Bearer invalid", "GET");
    await call("admin/subs", 401, {}, "", "GET");
    console.log("PASS CORS, headers, input controls, anonymous admin gate");
    const one = await call("members/signup", 201, a),
      two = await call("members/signup", 201, b);
    const A = "Member " + one.sessionToken,
      B = "Member " + two.sessionToken;
    await call("members/signup", 409, a);
    await call("members/session", 401);
    await call("members/login", 401, { ...a, password: "Some other password" });
    await call("upload-url", 401);
    await call("submit", 401);
    await call("track/artist@example.org", 410, {}, "", "GET");
    await call("members/detail", 404, { id: "legacy" }, A);
    const email = "artist@example.org";
    const no = await call(
      "members/request",
      200,
      { email: "unmatched@example.org" },
      B,
    );
    assert.deepEqual(await call("members/request", 200, { email }, A), no);
    await call("admin/member-claims", 401, {}, A, "GET");
    await call(
      "admin/member-claims",
      401,
      {},
      "Bearer " + one.sessionToken,
      "GET",
    );
    await call("members/session", 401, {}, "Member " + admin.slice(7));
    const {
      requests: [row],
    } = await call("admin/member-claims", 200, {}, admin, "GET");
    await pg.query(
      "UPDATE submission_claims SET requested_at=now()-interval '31 days' WHERE id=$1",
      [row.id],
    );
    await call("admin/member-claims", 404, { id: row.id }, admin);
    assert.equal(
      (await call("admin/member-claims", 200, {}, admin, "GET")).requests
        .length,
      0,
    );
    await call("members/request", 200, { email }, A);
    const { code } = await call(
      "admin/member-claims",
      200,
      { id: row.id },
      admin,
    );
    await call(
      "members/claim",
      400,
      { email: "different@example.org", code },
      B,
    );
    assert.equal(
      (await call("members/claim", 200, { email, code }, A)).linked,
      1,
    );
    await call("members/claim", 400, { email, code }, B);
    await call("members/detail", 404, { id: "legacy" }, B);
    await call("members/photo", 404, { id: "legacy", index: 0 }, B);
    const photo = await call(
      "members/photo",
      200,
      { id: "legacy", index: 0 },
      A,
    );
    assert.ok(photo.url.includes("Expires=120"));
    assert.ok(
      new URL(photo.url).searchParams
        .get("response-content-disposition")
        .includes("Example-artist_Night-Studies_legacy_01.jpg"),
    );
    const entry = await call("members/detail", 200, { id: "legacy" }, A);
    assert.ok(
      !JSON.stringify(entry).includes("INTERNAL-ONLY") && !entry.entry.rating,
    );
    await call(
      "admin/subs/legacy",
      200,
      { status: "accepted" },
      admin,
      "PATCH",
    );
    let dashboard = await call("members/session", 200, {}, A);
    assert.equal(dashboard.submissions[0].status, "accepted");
    assert.equal(
      (await call("members/detail", 200, { id: "legacy" }, A)).entry.history[0]
        .status,
      "accepted",
    );
    console.log(
      "PASS registration, claims, private details, history, file controls, old lookup retired",
    );
    await call("admin/capacity", 401, {}, A, "GET");
    const storage = await call("admin/capacity", 200, {}, admin, "GET");
    assert.equal(storage.bucket.bytes, 400);
    assert.equal(storage.bucket.expired, 99);
    assert.ok(!JSON.stringify(storage).includes("example.jpg"));
    const first = await call(
      "members/draft-key",
      200,
      { username: "artist_one" },
      A,
    );
    assert.equal(
      first.key,
      (await call("members/draft-key", 200, { username: "artist_one" }, A)).key,
    );
    await call("members/draft-key", 409, { username: "artist_one" }, B);
    await Promise.all(
      Array.from({ length: 25 }, async () => {
        await Promise.all([
          call("members/session", 200, {}, A),
          call("admin/capacity", 200, {}, admin, "GET"),
          call("members/detail", 404, { id: "legacy" }, B),
        ]);
      }),
    );
    console.log("PASS parallel account, admin and cross-account isolation");
    const files = await Promise.all(
      Array.from({ length: 20 }, async () => {
        const d = await call(
          "upload-url",
          200,
          { filename: "test.jpg", fileSize: 2500, contentType: "image/jpeg" },
          A,
        );
        assert.ok(d.fileKey.startsWith("incoming/"));
        return d.fileKey;
      }),
    );
    assert.equal(new Set(files).size, 20);
    const payload = {
      intent: require("node:crypto").randomUUID(),
      name: "Alex",
      series: "Breeze",
      email,
      credits: "test",
      consent: true,
      files,
      issue: "fake",
    };
    await call("submit", 400, payload, B);
    global.invalidHeader = true;
    await call("submit", 400, payload, A);
    global.invalidHeader = false;
    const retries = await Promise.all(
      Array.from({ length: 4 }, () => call("submit", 200, payload, A)),
    );
    const accepted = retries[0];
    console.log("Storage copies", global.copies);
    assert.equal(global.copies, files.length);
    assert.ok(retries.every((r) => r.id === accepted.id));
    const after = await call("submit", 200, payload, A);
    assert.equal(accepted.id, after.id);
    assert.equal(
      (await call("members/receipt", 200, { intent: payload.intent }, B)).id,
      null,
    );
    assert.equal(
      (await call("members/receipt", 200, { intent: payload.intent }, A)).id,
      accepted.id,
    );
    assert.equal((await pg.query("SELECT * FROM discord_jobs")).rows.length, 1);
    console.log(
      "PASS paginated inventory, access isolation, draft keys, idempotent retry and single job",
    );
    const storedKeys = (
      await pg.query("select files from submissions where series='Breeze'")
    ).rows[0].files;
    assert.equal(storedKeys.length, 20);
    assert.ok(storedKeys.every((v) => !files.includes(v)));

    await call("submit", 400, { ...payload, intent: undefined }, A);
    dashboard = await call("members/session", 200, {}, A);
    assert.equal(dashboard.submissions.length, 2);
    assert.ok(!JSON.stringify(dashboard).includes("fake"));
    assert.equal(
      (await call("members/session", 200, {}, B)).submissions.length,
      0,
    );
    console.log(
      "PASS owned uploads, submit, concurrency guard and correct current issue",
    );
    const sha = (value) =>
      require("node:crypto").createHash("sha256").update(value).digest("hex");
    await pg.query(
      "UPDATE photographer_sessions SET last_seen_at=now()-interval '31 minutes' WHERE digest=$1",
      [sha(two.sessionToken)],
    );
    await call("members/session", 401, {}, B);
    await call("members/session", 200, {}, A);
    await call("admin/activity", 200, {}, admin);
    const idleToken = (
      await call("admin/login", 200, { password: adminPassword })
    ).token;
    await pg.query(
      "UPDATE editorial_sessions SET last_seen_at=now()-interval '31 minutes' WHERE digest=$1",
      [sha(idleToken)],
    );
    await call("admin/activity", 401, {}, "Bearer " + idleToken);
    await call("admin/activity", 200, {}, admin);
    console.log(
      "PASS idle sessions expire independently for editors and photographers",
    );
    const second = await call("members/login", 200, a);
    const password = "a new test password 2026";
    const firstRecovery = await call("members/recover", 200, {
      ...a,
      password,
      recovery: one.recovery,
    });
    await call("members/session", 401, {}, A);
    await call("members/session", 401, {}, "Member " + second.sessionToken);
    await call("members/recover", 400, {
      ...a,
      password,
      recovery: one.recovery,
    });
    const changed = await call(
      "members/password",
      200,
      { oldPassword: password, password: a.password },
      "Member " + firstRecovery.sessionToken,
    );
    await call(
      "members/session",
      401,
      {},
      "Member " + firstRecovery.sessionToken,
    );
    await call(
      "members/logout",
      200,
      { all: true },
      "Member " + changed.sessionToken,
    );
    await call("members/session", 401, {}, "Member " + changed.sessionToken);
    console.log(
      "PASS login, single-use recovery, rotation, session revocation and logout",
    );
    const { TOTP } = await import("otpauth");
    const pair = await call(
      "admin/security/setup",
      200,
      { current: adminPassword },
      admin,
    );
    const otp = new TOTP({ secret: pair.secret });
    const setupCode = otp.generate();
    const enrolled = await pg.query(
      "SELECT setup_factor,setup_digest FROM editorial_sessions WHERE setup_until IS NOT NULL",
    );
    assert.ok(
      enrolled.rows[0].setup_factor &&
        !enrolled.rows[0].setup_factor.includes(pair.secret),
    );
    assert.ok(!JSON.stringify(enrolled.rows).includes(pair.backup));
    await call(
      "admin/security/enable",
      200,
      { current: adminPassword, code: setupCode },
      admin,
    );
    await call("admin/activity", 401, {}, admin);
    assert.equal(
      (await call("admin/login", 200, { password: adminPassword }))
        .secondFactor,
      true,
    );
    await call("admin/login", 401, {
      password: adminPassword,
      code: setupCode,
    });
    // Move the recorded time step back to simulate the next code period.
    const tick = () =>
      pg.exec("UPDATE editorial_account SET last_step=last_step-2");
    await tick();
    const secured =
      "Bearer " +
      (
        await call("admin/login", 200, {
          password: adminPassword,
          code: otp.generate(),
        })
      ).token;
    const changedPassword = "temporary fixture password";
    await tick();
    await call(
      "admin/password",
      200,
      {
        current: adminPassword,
        password: changedPassword,
        code: otp.generate(),
      },
      secured,
    );
    await tick();
    const changedSession =
      "Bearer " +
      (
        await call("admin/login", 200, {
          password: changedPassword,
          code: otp.generate(),
        })
      ).token;
    const recovered = await call("admin/login", 200, {
      password: changedPassword,
      code: pair.backup,
    });
    assert.equal(recovered.recovered, true);
    await call("admin/activity", 401, {}, changedSession);
    const afterRecovery = "Bearer " + recovered.token;
    const secondPair = await call(
      "admin/security/setup",
      200,
      { current: changedPassword },
      afterRecovery,
    );
    const nextOtp = new TOTP({ secret: secondPair.secret });
    await call(
      "admin/security/enable",
      200,
      { current: changedPassword, code: nextOtp.generate() },
      afterRecovery,
    );
    await call("admin/login", 401, {
      password: changedPassword,
      code: pair.backup,
    });
    await tick();
    const nextSession =
      "Bearer " +
      (
        await call("admin/login", 200, {
          password: changedPassword,
          code: nextOtp.generate(),
        })
      ).token;
    await tick();
    await call(
      "admin/security/disable",
      200,
      { current: changedPassword, code: nextOtp.generate() },
      nextSession,
    );
    const reset =
      "Bearer " +
      (await call("admin/login", 200, { password: changedPassword })).token;
    await call(
      "admin/password",
      200,
      { current: changedPassword, password: adminPassword },
      reset,
    );
    admin =
      "Bearer " +
      (await call("admin/login", 200, { password: adminPassword })).token;
    console.log(
      "PASS two-step enrollment, fresh codes, password change, one-time backup, disable and revocation",
    );
    const aged =
      "Bearer " +
      (await call("admin/login", 200, { password: adminPassword })).token;
    const hash = require("node:crypto")
      .createHash("sha256")
      .update(aged.slice(7))
      .digest("hex");
    await pg.query(
      "UPDATE editorial_sessions SET expires_at=now()-interval '1 second' WHERE digest=$1",
      [hash],
    );
    await call("admin/member-claims", 401, {}, aged, "GET");
    const other =
      "Bearer " +
      (await call("admin/login", 200, { password: adminPassword })).token;
    await call("admin/logout", 200, {}, other);
    await call("admin/member-claims", 401, {}, other, "GET");
    await call(
      "admin/password",
      200,
      { current: adminPassword, password: "brand new local fixture" },
      admin,
    );
    await call("admin/member-claims", 401, {}, admin, "GET");
    process.env.ADMIN_PASSWORD = adminPassword;
    await initializeAdmin();
    await call("admin/login", 401, { password: adminPassword });
    await call("admin/login", 200, { password: "brand new local fixture" });
    for (let i = 0; i < 2; i++)
      await call("admin/login", 401, { password: "local wrong" });
    await call("admin/login", 429, { password: "local wrong" });
    console.log(
      "PASS admin migration, password reset, logout and login rate limiter",
    );
  } finally {
    http.close();
    await pg.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
  process.exit(1);
});
