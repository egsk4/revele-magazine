import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell } from "../src/lib/csv.ts";
import { fitEmbed } from "../src/lib/discordWebhook.ts";
import { SUBMISSION_KEY } from "../src/lib/uploadKeys.ts";

test("csvCell neutralises spreadsheet formulas and quotes specials", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-1+1"), "'-1+1");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell(null), "");
});

test("fitEmbed clips to Discord limits and fills empty values", () => {
  const e = fitEmbed({
    title: "t",
    fields: [
      { name: "a", value: "y".repeat(3000) },
      { name: "b", value: "" },
    ],
  });
  assert.equal(e.fields![0].value.length, 1024);
  assert.equal(e.fields![1].value, "—");
  const big = fitEmbed({ fields: Array.from({ length: 10 }, (_, i) => ({ name: `n${i}`, value: "z".repeat(1024) })) });
  assert.ok(big.fields!.reduce((n, f) => n + f.name.length + f.value.length, 0) <= 6000);
});

test("only keys made by /api/upload-url are accepted", () => {
  const id = "123e4567-e89b-12d3-a456-426614174000";
  assert.ok(SUBMISSION_KEY.test(`submissions/${id}.jpg`));
  assert.ok(!SUBMISSION_KEY.test(`featured/${id}.jpg`));
  assert.ok(!SUBMISSION_KEY.test(`submissions/../${id}.jpg`));
  assert.ok(!SUBMISSION_KEY.test(`submissions/${id}.html`));
});

import { postDiscord, submissionEmbed } from "../src/lib/discordWebhook.ts";

test("Discord waits for confirmation and reports missing or rejected hooks", async (t) => {
  const hook = "https://example.invalid/hook";
  const request = t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.searchParams.get("wait"), "true");
    return new Response("{}", { status: 200 });
  });
  assert.equal((await postDiscord(undefined, {})).ok, false);
  assert.equal((await postDiscord(hook, { title: "signup" })).ok, true);
  request.mock.mockImplementation(async () => new Response("", { status: 404 }));
  assert.equal((await postDiscord(hook, {})).ok, false);
  assert.equal(request.mock.callCount(), 2);
});

test("Discord global limits respect the longer retry delay across all three channels", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ global: true, retry_after: 120 }, { status: 429, headers: { "retry-after": "30" } }),
  );
  const first = await postDiscord("https://example.invalid/newsletter", {});
  assert.equal(first.retryAfter, 120);
  const second = await postDiscord("https://example.invalid/edits", {});
  assert.ok(!second.ok && second.retryAfter > 115);
  const third = await postDiscord("https://example.invalid/submissions", {});
  assert.ok(!third.ok && third.retryAfter > 115);
  assert.equal(request.mock.callCount(), 1);
});

test("replayed submissions retain the original timestamp and ID without disclosing storage keys", () => {
  const consent_at = new Date("2026-12-21T18:43:52Z");
  const embed = fitEmbed(
    submissionEmbed({
      id: "test-id",
      series: "Sample",
      name: "Test",
      email: "test@example.invalid",
      instagram: null,
      credits: "Team",
      issue: "01",
      story: "a".repeat(5000),
      files: ["private-key"],
      consent_at,
      consent_version: "v1",
    }),
  );
  assert.equal(embed.timestamp, consent_at.toISOString());
  assert.ok(embed.fields?.some((f) => f.value === "test-id"));
  assert.ok(embed.fields?.every((f) => f.value.length <= 1024));
  assert.ok(!JSON.stringify(embed).includes("private-key"));
});
