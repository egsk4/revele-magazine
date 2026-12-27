import test from "node:test";
import assert from "node:assert/strict";
import { allowedOrigin, validJson } from "../src/lib/requestPolicy.ts";
import { imageHeaderMatches } from "../src/lib/imageHeader.ts";

test("only the magazine origins and server calls pass the production origin policy", () => {
  for (const origin of [
    undefined,
    "https://www.revelemagazine.com",
    "https://revelemagazine.com",
  ])
    assert.equal(allowedOrigin(origin), true);
  for (const origin of [
    "https://other.vercel.app",
    "null",
    "http://localhost:3000",
    "https://revelemagazine.com.example.org",
  ])
    assert.equal(allowedOrigin(origin), false);
  assert.equal(allowedOrigin("http://localhost:3000", true), true);
});

test("text fields support editorial punctuation but not control characters or reserved keys", () => {
  assert.equal(validJson({ credits: "D’Angelo & Co.\nCamera <35 mm>" }), true);
  assert.equal(validJson({ contact: "name\u0000hidden" }), false);
  assert.equal(validJson({ constructor: "unknown" }), false);
  let obj: unknown = "end";
  for (let i = 0; i < 20; i++) obj = [obj];
  assert.equal(validJson(obj), false);
});

test("file type, suffix and image signature must agree", () => {
  for (const [type, extension, head] of [
    ["jpeg", "jpg", "ffd8ff"],
    ["tiff", "tif", "49492a00"],
    ["png", "png", "89504e470d0a1a0a0000000d49484452"],
    ["webp", "webp", "52494646aaaaaaaa57454250"],
  ]) {
    const bytes = Buffer.from(head.padEnd(64, "0"), "hex");
    assert.ok(imageHeaderMatches("photo." + extension, "image/" + type, bytes));
    assert.equal(
      imageHeaderMatches("photo." + extension, "text/plain", bytes),
      false,
    );
    assert.equal(
      imageHeaderMatches(
        "photo." + extension,
        "image/" + type,
        Buffer.alloc(32),
      ),
      false,
    );
    assert.equal(
      imageHeaderMatches(
        "photo." + extension,
        "image/" + type,
        bytes.slice(0, 4),
      ),
      false,
    );
  }
});
