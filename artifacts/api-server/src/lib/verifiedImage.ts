import {
  GetObjectCommand,
  CopyObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { r2, R2_BUCKET } from "./r2";
import { imageHeaderMatches } from "./imageHeader";

export class InvalidImage extends Error {}
export async function verifyImage(key: string, max: number) {
  const object = await r2.send(
    new GetObjectCommand({ Bucket: R2_BUCKET, Key: key, Range: "bytes=0-31" }),
  );
  const size = Number(object.ContentRange?.split("/")[1]);
  if (
    !object.Body ||
    !object.ETag ||
    !object.ContentLength ||
    object.ContentLength > 32 ||
    !Number.isSafeInteger(size) ||
    size < 16 ||
    size > max
  ) {
    if (object.Body && "destroy" in object.Body) object.Body.destroy();
    throw new InvalidImage();
  }
  const header = await object.Body.transformToByteArray();
  if (!imageHeaderMatches(key, object.ContentType, header))
    throw new InvalidImage();
  return { key, size, etag: object.ETag, type: object.ContentType };
}

export async function discardCopies(keys: string[]) {
  await Promise.allSettled(
    keys.map((Key) =>
      r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key })),
    ),
  );
}

// Browser PUT links remain valid for several minutes. Keep a separate verified
// object that the original PUT URL cannot modify, even during that window.
export async function sealSeries(keys: string[]) {
  const verified = [];
  let total = 0;
  for (let start = 0; start < keys.length; start += 4) {
    const batch = await Promise.all(
      keys
        .slice(start, start + 4)
        .map((key) => verifyImage(key, 300 * 1024 ** 2)),
    );
    for (const item of batch) {
      total += item.size;
      if (total > 1024 ** 3) throw new InvalidImage();
      verified.push(item);
    }
  }
  const copies: string[] = [];
  try {
    for (let start = 0; start < verified.length; start += 4) {
      const batch = await Promise.allSettled(
        verified.slice(start, start + 4).map(async (item) => {
          const Key =
            "submissions/" + randomUUID() + "." + item.key.split(".").pop();
          const result = await r2.send(
            new CopyObjectCommand({
              Bucket: R2_BUCKET,
              Key,
              CopySource: R2_BUCKET + "/" + item.key,
              CopySourceIfMatch: item.etag,
              MetadataDirective: "REPLACE",
              ContentType: item.type,
              CacheControl: "private, no-store",
            }),
          );
          if (!result.CopyObjectResult?.ETag) throw Error("Image copy failed");
          return Key;
        }),
      );
      for (const item of batch)
        if (item.status === "fulfilled") copies.push(item.value);
      if (batch.some((item) => item.status === "rejected"))
        throw Error("Unable to save verified image");
    }
    return copies;
  } catch (err) {
    await discardCopies(copies);
    throw err;
  }
}
