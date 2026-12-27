import { test } from "node:test";
import assert from "node:assert/strict";
import { publicSnapshot } from "../src/lib/publicSnapshot.ts";

test("a burst of readers shares one query and publication clears it", async () => {
  let reads = 0;
  const snapshot = publicSnapshot(async () => ++reads);
  const values = await Promise.all(Array.from({ length: 300 }, snapshot.get));
  assert.deepEqual([...new Set(values)], [1]);
  assert.equal(await snapshot.get(), 1);
  snapshot.clear();
  assert.equal(await snapshot.get(), 2);
});

test("failed and expired reads are retried", async () => {
  let reads = 0;
  const snapshot = publicSnapshot(async () => {
    if (++reads === 1) throw Error("unavailable");
    return reads;
  }, 0);
  await assert.rejects(snapshot.get(), /unavailable/);
  assert.equal(await snapshot.get(), 2);
  assert.equal(await snapshot.get(), 3);
});
