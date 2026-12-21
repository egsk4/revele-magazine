import test from "node:test";
import assert from "node:assert/strict";
import { buffer } from "node:stream/consumers";
import { exportNames, seriesZip } from "../src/lib/seriesExport.ts";

const sub = {
  name: "Éva Chen", id: "a727c2f2-123", series: "../Night / Bloom",
  files: ["submissions/x.jpg", "submissions/y.tif"],
  credits: "<script>bad()</script>", instagram: "@eva", issue: "01",
  notes: "private feedback", email: "test@example.org",
};

test("portable credited names preserve order and distinguish submissions", () => {
  const names = exportNames(sub);
  assert.deepEqual(names.frames, ["Éva-Chen_Night-Bloom_a727c2f2_01.jpg", "Éva-Chen_Night-Bloom_a727c2f2_02.tif"]);
  assert.notEqual(names.archive, exportNames({...sub,id:"another"}).archive);
});

test("archive reads each original in order, excluding admin fields", async () => {
  const seen: string[] = [];
  const zip = await buffer(seriesZip(sub, async function* (key) {
    seen.push(key);
    yield Buffer.from("test-original-"+key);
  }));
  assert.deepEqual(seen, sub.files);
  for (const entry of ["index.html","Credits.txt",...exportNames(sub).frames]) assert.ok(zip.includes(entry));
  assert.ok(!zip.includes(sub.notes) && !zip.includes(sub.email));
  assert.ok(zip.includes("test-original-submissions/x.jpg"));
});

test("missing originals fail the download", async () => {
  await assert.rejects(buffer(seriesZip(sub, async function* () { throw new Error("missing"); })), /missing/);
});
