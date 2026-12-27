import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/member.js";
import { SITE_URL, API_BASE } from "../seo-config.js";
const site = new URL(SITE_URL);
const token = "x".repeat(43),
  cookie = "__Host-revele_session=" + token;

async function call(action, headers = {}, body = {}, method = "POST") {
  const req = {
    method,
    body: { action, ...body },
    headers: {
      origin: site.origin,
      host: site.host,
      "content-type": "application/json",
      "x-revele-client": "member",
      ...headers,
    },
  };
  const res = {
    headers: {},
    setHeader(key, value) {
      this.headers[key] = value;
    },
    end(data) {
      this.body = JSON.parse(data);
    },
  };
  await handler(req, res);
  assert.match(res.headers["Cache-Control"], /no-store/);
  return res;
}

test("only first-party JSON requests can use the member bridge", async (t) => {
  const spy = t.mock.method(globalThis, "fetch", () => {
    throw Error("No calls expected");
  });
  for (const headers of [
    { origin: "https://example.org" },
    { origin: "" },
    { host: "example.org" },
    { "sec-fetch-site": "cross-site" },
    { "content-type": "text/plain" },
    { "x-revele-client": "" },
  ]) {
    assert.equal((await call("login", headers)).statusCode, 403);
  }
  assert.equal((await call("login", {}, {}, "GET")).statusCode, 405);
  for (const action of [
    "__proto__",
    "constructor",
    "admin/subs",
    "../settings",
    ["login"],
  ])
    assert.equal((await call(action)).statusCode, 400);
  for (const action of [
    "detail",
    "photo",
    "submit",
    "upload",
    "password",
    "claim",
    "request",
  ])
    assert.equal(
      (await call(action, { cookie: "other_" + cookie })).statusCode,
      401,
    );
  assert.deepEqual((await call("session")).body, { member: null });
  assert.equal(spy.mock.callCount(), 0);
});

test("login sets only a secure HttpOnly host cookie and never returns a token to browser code", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, API_BASE + "/api/members/login");
    assert.equal(opts.headers.Authorization, undefined);
    assert.equal(opts.redirect, "error");
    assert.deepEqual(JSON.parse(opts.body), { username: "artist" });
    return Response.json({ sessionToken: token, username: "artist" });
  });
  const result = await call("login", { cookie }, { username: "artist" });
  assert.deepEqual(result.body, { username: "artist" });
  assert.equal(
    result.headers["Set-Cookie"],
    cookie + "; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax",
  );
});

test("member identity comes from the session cookie and cannot be supplied by client headers", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, API_BASE + "/api/members/detail");
    assert.deepEqual(opts.headers, {
      "Content-Type": "application/json",
      Authorization: "Member " + token,
    });
    assert.deepEqual(JSON.parse(opts.body), { id: "series" });
    return Response.json({ entry: { id: "series" } });
  });
  const result = await call(
    "detail",
    { cookie: "foo=abc; " + cookie, authorization: "Bearer other" },
    { id: "series" },
  );
  assert.deepEqual(result.body, { entry: { id: "series" } });
});

test("expired sessions clear the cookie and logout also clears it during an outage", async (t) => {
  const spy = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "expired" }, { status: 401 }),
  );
  const session = await call("session", { cookie });
  assert.deepEqual(session.body, { member: null });
  assert.match(session.headers["Set-Cookie"], /Max-Age=0;/);
  spy.mock.mockImplementation(async () => {
    throw Error("backend offline");
  });
  const logout = await call("logout", { cookie });
  assert.equal(logout.statusCode, 503);
  assert.match(logout.headers["Set-Cookie"], /Max-Age=0;/);
  assert.ok(!JSON.stringify(logout.body).includes("backend offline"));
});
