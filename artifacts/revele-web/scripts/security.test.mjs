import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const base = dirname(fileURLToPath(new URL("../index.html", import.meta.url)));
const read = (name) => readFileSync(join(base, name), "utf8");

test("production policy disallows inline scripts, eval, framing and plugins", () => {
  const headers = JSON.parse(read("vercel.json")).headers.find(
    (h) => h.source === "/(.*)",
  ).headers;
  const policy = headers.find((h) => h.key === "Content-Security-Policy").value;
  assert.match(policy, /script-src 'self';/);
  assert.match(policy, /script-src-attr 'none'/);
  assert.doesNotMatch(policy, /unsafe-eval/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /object-src 'none'/);
  assert.doesNotMatch(read("index.html"), /<script(?![^>]* src=)|\son\w+\s*=/i);
  assert.doesNotMatch(
    read("public/assets/revele.js"),
    /\son(click|change|input|keydown|error)=/i,
  );
});
test("the public directory has no environment files, backups, source maps or secrets", () => {
  for (const path of readdirSync(join(base, "public"), { recursive: true })) {
    assert.doesNotMatch(
      path,
      /(^|\/)\.|\.(map|pem|bak|key|sql|log|p12|zip|dump)$/i,
    );
    if (!/\.(js|css|html|svg|txt)$/i.test(path)) continue;
    const content = read("public/" + path);
    assert.ok(
      !/discord(?:app)?\.com\/api\/webhooks\/\d+\/|postgres(?:ql)?:\/\/\S+:\S+@|BEGIN (?:RSA )?PRIVATE KEY/.test(
        content,
      ),
      path,
    );
  }
});

test("dynamic pages apply the same browser policy as static HTML", async () => {
  const { default: middleware } = await import("../middleware.js");
  const page = await middleware(
    new Request("https://example.org/no-such-route"),
  );
  assert.equal(page.status, 404);
  for (const { key, value } of JSON.parse(read("vercel.json")).headers[0]
    .headers)
    assert.equal(page.headers.get(key), value);
});
