import test from "node:test";
import assert from "node:assert/strict";
import { reconcileDraft } from "../public/assets/publication-drafts.js";
const original = {
  revision: 5,
  deadline: null,
  hiddenPages: ["mood"],
  site: { media: { hero1: { x: 10, y: 20 } }, copy: { about: "A", home: "B" } },
};
test("a draft keeps independent edits from a second tab", () => {
  const draft = structuredClone(original),
    latest = structuredClone(original);
  draft.hiddenPages.push("issue");
  draft.site.copy.home = "C";
  latest.revision++;
  latest.hiddenPages = ["status"];
  latest.site.copy.about = "D";
  latest.site.title = "New title";
  const { merged, conflicts } = reconcileDraft(original, draft, latest);
  assert.deepEqual(conflicts, []);
  assert.equal(merged.revision, 6);
  assert.equal(merged.site.title, "New title");
  assert.deepEqual(merged.site.copy, { about: "D", home: "C" });
  assert.deepEqual(merged.hiddenPages, ["status", "issue"]);
  assert.equal(latest.site.copy.home, "B");
});
test("identify conflicting photos and deadlines before publishing", () => {
  const draft = structuredClone(original),
    latest = structuredClone(original);
  draft.deadline = "2027-01-01";
  latest.deadline = "2027-01-04";
  draft.site.media.hero1.x = 5;
  latest.site.media.hero1 = { file: "other.jpg" };
  const { merged, conflicts } = reconcileDraft(original, draft, latest);
  assert.deepEqual(conflicts, ["deadline", "media · hero1"]);
  assert.deepEqual(merged.site.media.hero1, { x: 5, y: 20 });
  assert.equal(merged.deadline, draft.deadline);
});
test("reverting custom content removes that override without losing new fields", () => {
  const draft = structuredClone(original),
    latest = structuredClone(original);
  delete draft.site.media;
  delete draft.site.copy.home;
  latest.site.media.hero1 = { y: 20, x: 10 };
  latest.site.copy.faq = "New";
  const { merged, conflicts } = reconcileDraft(original, draft, latest);
  assert.deepEqual(conflicts, []);
  assert.equal(merged.site.media, undefined);
  assert.deepEqual(merged.site.copy, { about: "A", faq: "New" });
});
