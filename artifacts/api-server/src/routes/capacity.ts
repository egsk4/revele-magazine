import { Router } from "express";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { pool } from "@workspace/db";
import { diagnostics } from "../lib/diagnostics";
import { r2, R2_BUCKET } from "../lib/r2";
import { requireAdmin } from "../middleware/requireAdmin";

async function inventory() {
  const {
    rows: [db],
  } =
    await pool.query(`SELECT pg_database_size(current_database())::text AS bytes,
 (SELECT count(*)::int FROM submissions) AS entries,
 (SELECT count(*)::int FROM discord_jobs) AS pending`);
  const total = {
    bytes: 0,
    objects: 0,
    temporary: 0,
    expired: 0,
    archive: 0,
    site: 0,
    other: 0,
  };
  let token: string | undefined;
  const signal = AbortSignal.timeout(25000);
  for (let page = 0; page < 100; page++) {
    const response = await r2.send(
      new ListObjectsV2Command({
        Bucket: R2_BUCKET,
        MaxKeys: 1000,
        ContinuationToken: token,
      }),
      { abortSignal: signal },
    );
    if (!response.Contents && response.KeyCount !== 0)
      throw Error("Incomplete inventory");
    for (const item of response.Contents ?? []) {
      const size = item.Size,
        key = item.Key;
      if (!key || size === undefined || !Number.isSafeInteger(size) || size < 0)
        throw Error("Invalid storage data");
      total.objects++;
      total.bytes += size;
      if (key.startsWith("incoming/")) {
        total.temporary += size;
        if (
          item.LastModified &&
          item.LastModified.getTime() < Date.now() - 48 * 3600000
        )
          total.expired += size;
      } else if (key.startsWith("submissions/")) total.archive += size;
      else if (key.startsWith("site/") || key.startsWith("featured/"))
        total.site += size;
      else total.other += size;
    }
    if (!response.IsTruncated)
      return {
        at: new Date().toISOString(),
        bucket: total,
        databaseBytes: Number(db.bytes),
        entries: db.entries,
        pending: db.pending,
      };
    if (
      !response.NextContinuationToken ||
      token === response.NextContinuationToken
    )
      break;
    token = response.NextContinuationToken;
  }
  throw Error("Inventory incomplete");
}
const router = Router();
let cached: ReturnType<typeof inventory> | undefined,
  until = 0;
router.get("/admin/capacity", requireAdmin, async (_req, res) => {
  if (!cached || Date.now() > until) {
    until = Date.now() + 300000;
    cached = inventory().catch((e) => {
      until = Date.now() + 30000;
      throw e;
    });
  }
  try {
    res.json(await cached);
  } catch {
    res
      .status(503)
      .json({
        error:
          "Inventory unavailable. Check R2 list permissions and database access. Try again shortly.",
      });
  }
});
// A lightweight snapshot only; unlike capacity inventory this makes no storage requests.
router.get("/admin/diagnostics", requireAdmin, (_req,res)=>{
  res.json({...diagnostics(),databasePool:{total:pool.totalCount,idle:pool.idleCount,waiting:pool.waitingCount}});
});
export default router;
