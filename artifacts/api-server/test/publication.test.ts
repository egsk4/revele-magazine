import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accepting,
  PUBLIC_PAGES,
  pageList,
  metric,
  validSite,
  assetExtension,
} from "../src/lib/publication.ts";

test("no uploads or submissions at the deadline, when hidden, or without settings", () => {
  const row = { hiddenPages: [], deadline: new Date(1000) };
  assert.equal(accepting(row, 999), true);
  assert.equal(accepting(row, 1000), false);
  assert.equal(accepting(row, 1001), false);
  assert.equal(accepting({ deadline: null, hiddenPages: ["submit"] }), false);
  assert.equal(accepting({ deadline: null, hiddenPages: [] }), true);
  assert.equal(accepting(), false);
});
test("page options never include admin", () => {
  assert.deepEqual(pageList(PUBLIC_PAGES), PUBLIC_PAGES);
  assert.deepEqual(pageList(["home", "home"]), ["home"]);
  assert.equal(pageList(["admin"]), null);
});
test("only known publication fields and editorial photo references pass", () => {
  const file = "c239abc8-9390-404a-90fa-b16b2abced30.jpg";
  assert.ok(
    validSite({
      title: "A new issue",
      accent: "#eeff00",
      media: { hero1: { file, alt: "Portrait", x: 0, y: 100 } },
      links: { global: "https://example.org" },
    }),
  );
  for (const site of [
    { html: "" },
    { links: { a: "javascript:alert(1)" } },
    { media: { a: { file: "../submissions/test.jpg" } } },
    { media: { a: { x: 101 } } },
    { copy: { constructor: "x" } },
    { accent: "red;" },
    { analytics: 1 },
  ])
    assert.equal(validSite(site), false);
  assert.equal(
    assetExtension(Buffer.from("<svg><title>test</title></svg>")),
    null,
  );
});
test("metrics require consent and return only fixed, non-identifying buckets", () => {
  const input = { page: "article", device: "phone", event: "view" };
  assert.equal(metric(input), null);
  assert.deepEqual(
    metric({ ...input, consent: true, email: "private" }),
    input,
  );
  assert.equal(metric({ ...input, consent: true, page: "/admin" }), null);
  assert.equal(metric({ ...input, consent: true, event: "unknown" }), null);
});
