// PATH IN YOUR REPO: artifacts/api-server/src/lib/r2.ts
//
// S3-compatible client configured for Cloudflare R2.

import { S3Client } from "@aws-sdk/client-s3";

export const R2_BUCKET = process.env.R2_BUCKET_NAME ?? "";

export const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
  },
});

import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { db } from "@workspace/db";
import { featured } from "@workspace/db/schema";

// Keys still used by a featured entry must never be deleted (older entries share keys with their submission).
export async function deleteUnusedKeys(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const rows = await db.select({ images: featured.images }).from(featured);
  const used = new Set(rows.flatMap((r) => r.images ?? []));
  const doomed = keys.filter((k) => !used.has(k));
  const results = await Promise.allSettled(
    doomed.map((Key) => r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key }))),
  );
  return results.filter((r) => r.status === "fulfilled").length;
}
