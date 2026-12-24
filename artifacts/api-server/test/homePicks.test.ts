import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parsePicks,
  publishedPicks,
  pruneStoryPicks,
} from "../src/lib/homePicks.ts";

const a = { storyId: "a", key: "image-a.jpg" };
const b = { storyId: "a", key: "image-b.webp" };
const c = { storyId: "c", key: "image-c.png" };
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

test("only browser-ready photos are eligible even if the series includes originals", () => {
  for (const ext of ["tif", "TIFF", "pdf", "jpg.exe"]) {
    const file = { ...a, key: "original." + ext };
    assert.deepEqual(
      publishedPicks([file], [{ ...story, images: [file.key] }]),
      [],
    );
  }
  for (const ext of ["JPG", "jpeg", "png", "webp"]) {
    const file = { ...a, key: "photo." + ext };
    assert.equal(
      publishedPicks([file], [{ ...story, images: [file.key] }]).length,
      1,
    );
  }
});

test("unpublishing, deleting or withdrawing credit permanently removes only that story's picks", () => {
  for (const change of [
    null,
    { ...story, status: "draft" },
    { ...story, photographer: "" },
  ]) {
    const remaining = pruneStoryPicks([b, c, a], story.id, change);
    assert.deepEqual(remaining, [c]);
    assert.deepEqual(pruneStoryPicks(remaining, story.id, story), [c]);
  }
});

test("removing an image preserves the editor's order and reordering the series has no effect", () => {
  const refs = [b, c, a];
  assert.deepEqual(pruneStoryPicks(refs, story.id, story), refs);
  assert.deepEqual(
    pruneStoryPicks(refs, story.id, { ...story, images: [b.key] }),
    [b, c],
  );
});
