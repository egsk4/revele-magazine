import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { SITE_URL } from "../seo-config.js";
const env = {
  ASSETS: {
    fetch: async (req) => {
      assert.equal(new URL(req.url).pathname, "/index.html");
      return new Response(
        "<html><head><title>Sample</title></head><body>Magazine</body></html>",
      );
    },
  },
};
const get = (path) => worker.fetch(new Request(SITE_URL + path), env);
test("alternate host keeps the public page, private shell, sitemap, rules and missing page behavior", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ hiddenPages: [], featured: [], site: {} }),
  );
  for (const path of [
    "/",
    "/admin",
    "/status",
    "/robots.txt",
    "/sitemap.xml",
  ]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("X-Frame-Options"), "DENY");
    assert.match(
      await res.text(),
      path === "/robots.txt"
        ? /Sitemap/
        : path === "/sitemap.xml"
          ? /urlset/
          : /Magazine/,
    );
  }
  assert.equal((await get("/no-such-page")).status, 404);
  assert.equal((await get("/account")).status, 307);
  assert.equal((await get("/api/member")).status, 405);
});
test("alternate host retains proxy origin checks and secure cookies", async (t) => {
  const req = (origin) =>
    new Request(SITE_URL + "/api/member", {
      method: "POST",
      headers: {
        origin,
        "x-revele-client": "member",
        "content-type": "application/json",
      },
      body: JSON.stringify({ action: "login" }),
    });
  const spy = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ username: "test", sessionToken: "A".repeat(43) }),
  );
  assert.equal(
    (await worker.fetch(req("https://example.org"), env)).status,
    403,
  );
  assert.equal(spy.mock.callCount(), 0);
  const r = await worker.fetch(req(SITE_URL), env);
  assert.match(r.headers.get("set-cookie"), /HttpOnly; Secure/);
  assert.deepEqual(await r.json(), { username: "test" });
});
