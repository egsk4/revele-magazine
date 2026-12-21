import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenPages } from "../seo-config.js";
import middleware from "../middleware.js";
import sitemap from "../api/sitemap.js";

test("only optional pages can be hidden", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ hiddenPages: ["mood", "submit", "admin", "about", "terms"] }),
  );
  assert.deepEqual(await hiddenPages(), ["mood", "about"]);
  const redirect = await middleware(new Request("https://example.org/mood"));
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.get("location"), "https://example.org/");
});

test("the sitemap follows page visibility without hiding the submission form", async (t) => {
  const pages = ["press"];
  t.mock.method(globalThis, "fetch", async (url) =>
    String(url).endsWith("/settings") ? Response.json({ hiddenPages: pages }) : Response.json({ featured: [] }),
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
