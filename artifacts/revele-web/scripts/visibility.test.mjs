import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenPages, OPTIONAL_PAGES } from "../seo-config.js";
import middleware from "../middleware.js";
import sitemap from "../api/sitemap.js";

test("all public pages can be hidden while Admin is reserved", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      hiddenPages: ["mood", "submit", "admin", "about", "terms"],
    }),
  );
  assert.deepEqual((await hiddenPages()).sort(), [
    "about",
    "mood",
    "submit",
    "terms",
  ]);
  const redirect = await middleware(new Request("https://example.org/mood"));
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.get("location"), "https://example.org/");
});

test("the sitemap follows visibility while the call is open", async (t) => {
  const pages = ["press"];
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).endsWith("/settings")
      ? Response.json({ hiddenPages: pages, site: { issue: "Issue 02" }, deadline: "2099-01-01T00:00:00Z" })
      : Response.json({ featured: [] }),
  );
  let xml;
  const response = {
    setHeader() {},
    end(value) {
      xml = value;
    },
  };
  await sitemap({}, response);
  assert.ok(xml.includes("/submit</loc>"));
  assert.ok(xml.includes("/mood</loc>"));
  assert.ok(!xml.includes("/press</loc>"));
  pages.pop();
  await sitemap({}, response);
  assert.ok(xml.includes("/press</loc>"));
});

test("a cold API defaults to hiding Mood", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  assert.deepEqual(await hiddenPages(), ["mood"]);
});

test("closed submission routes and hidden stories are absent from the sitemap", async (t) => {
  const config = {
    deadline: "2020-01-01T00:00:00Z",
    hiddenPages: ["featured"],
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(config));
  let xml;
  await sitemap(
    {},
    {
      setHeader() {},
      end(value) {
        xml = value;
      },
    },
  );
  assert.doesNotMatch(xml, /\/(submit|featured)/);
  const redirect = await middleware(
    new Request("https://example.org/featured/story"),
  );
  assert.equal(redirect.headers.get("location"), "https://example.org/");
});
test("an offline site has no redirect loop, and private routes remain available", async (t) => {
  const config = { hiddenPages: ["home"] };
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).endsWith("/settings")
      ? Response.json(config)
      : new Response("<html><head></head></html>"),
  );
  const root = new Request("https://example.org/");
  assert.equal(
    (await middleware(root)).headers.get("location"),
    "https://example.org/about",
  );
  config.hiddenPages = OPTIONAL_PAGES;
  assert.match(await (await middleware(root)).text(), /noindex/);
  assert.equal(
    (await middleware(new Request("https://example.org/admin"))).status,
    200,
  );
});
test("published content cannot break out of the settings script", async (t) => {
  const str = "</script><script>alert(1)</script>";
  const config = {
    hiddenPages: [],
    site: { notice: str, titles: { home: str } },
  };
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).endsWith("/settings")
      ? Response.json(config)
      : new Response("<html><head></head></html>"),
  );
  const html = await (
    await middleware(new Request("https://example.org/"))
  ).text();
  assert.ok(!html.includes(str));
  assert.deepEqual(
    JSON.parse(html.match(/id="initial-publication">(.+?)<\/script>/)[1]),
    config,
  );
});

test("preload the published Issue 01 cover on the visible home page", async (t) => {
  const config = {
    hiddenPages: [],
    site: { media: { hero1: { file: "cover.jpg" } } },
  };
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).endsWith("/settings")
      ? Response.json(config)
      : new Response("<html><head></head></html>"),
  );
  const request = (path) =>
    middleware(new Request("https://example.org" + path)).then((r) => r.text());
  assert.match(
    await request("/"),
    /as="image" href="\/assets\/issue-01-print-cover.jpg"/,
  );
  assert.doesNotMatch(await request("/status"), /as="image"/);
  config.hiddenPages = OPTIONAL_PAGES;
  assert.doesNotMatch(await request("/"), /as="image"/);
});
