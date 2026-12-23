import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePicks, publishedPicks } from "../src/lib/homePicks.ts";

const a = { storyId: "a", key: "image-a" };
const b = { storyId: "a", key: "image-b" };
const c = { storyId: "c", key: "image-c" };
const story = {
  id: "a",
  series: "First",
  status: "published",
  photographer: "Artist",
  images: [a.key, b.key],
};

test("selection can be cleared, cannot repeat a photograph, and stops at five", () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ ...a, key: String(i) }));
  assert.deepEqual(parsePicks([]), []);
  assert.deepEqual(parsePicks(five), five);
  for (const invalid of [
    null,
    [null],
    {},
    [a, a],
    [a, { ...c, key: a.key }],
    [...five, a],
    [{ key: 42 }],
  ]) {
    assert.equal(parsePicks(invalid), null);
  }
});

test("preserves the editor's order and credits, independent of the order in the series", () => {
  const picks = parsePicks([
    { ...b, photographer: "Wrong", url: "untrusted" },
    a,
  ]);
  assert.deepEqual(picks, [b, a]);
  assert.deepEqual(
    publishedPicks(picks!, [story]),
    [b, a].map((ref) => ({ ...ref, series: "First", photographer: "Artist" })),
  );
});

test("unpublished, removed, uncredited and mismatched photos never appear", () => {
  for (const edit of [
    { status: "draft" },
    { id: "other" },
    { photographer: " " },
    { images: [b.key] },
    { series: null },
  ]) {
    assert.deepEqual(publishedPicks([a, c], [{ ...story, ...edit }]), []);
  }
  assert.deepEqual(publishedPicks([a, c], []), []);
});
