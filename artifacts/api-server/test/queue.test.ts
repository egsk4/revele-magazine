import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

// Exercise the actual worker scheduler without touching Discord or Postgres.
test("idle workers sleep, a new submission wakes them, and a failed delivery schedules a retry", async () => {
  const { outputFiles } = await build({
    entryPoints: [
      new URL("../src/lib/discordQueue.ts", import.meta.url).pathname,
    ],
    write: false,
    platform: "node",
    format: "cjs",
    bundle: true,
    plugins: [
      {
        name: "isolated",
        setup(b) {
          b.onResolve(
            { filter: /^@workspace\/db$|discordWebhook$/ },
            (args) => ({ path: args.path, namespace: "isolated" }),
          );
          b.onLoad({ filter: /.*/, namespace: "isolated" }, () => ({
            contents:
              "export const pool=fixture; export const submissionEmbed=()=>({});export const postDiscord=async()=>({ok:false,retryAfter:120})",
          }));
        },
      },
    ],
  });
  let next: any,
    wait = 0,
    owed: number | null = null,
    job = false;
  const fixture = {
    query: async (sql: string, args: unknown[]) => {
      if (sql.includes("min(due_at)")) return { rows: [{ ms: owed }] };
      if (sql.includes("RETURNING *"))
        return {
          rows: job
            ? [{ id: "submission:a", record_id: "a", attempts: 1 }]
            : [],
        };
      if (sql.includes("FROM submissions")) return { rows: [{}] };
      if (sql.includes("SET due_at")) {
        owed = Number(args[1]) * 1000;
        job = false;
        return { rows: [] };
      }
      throw Error("Unexpected statement");
    },
  };
  const worker: any = { exports: {} };
  new Function(
    "module",
    "require",
    "fixture",
    "setTimeout",
    "clearTimeout",
    outputFiles[0].text,
  )(
    worker,
    (await import("node:module")).createRequire(import.meta.url),
    fixture,
    (fn: any, delay: number) => {
      next = fn;
      wait = delay;
      return {
        unref() {
          return this;
        },
      };
    },
    () => {},
  );
  worker.exports.startDiscordQueue();
  await next();
  assert.equal(wait, 7200000);
  job = true;
  worker.exports.dispatchSubmission("submission:a");
  await new Promise((r) => setImmediate(r));
  assert.equal(wait, 15000);
  await next();
  assert.equal(wait, 120000);
});
