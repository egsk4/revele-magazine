// PATH IN YOUR REPO: artifacts/api-server/src/routes/upload.ts
//
// POST /api/upload-url  body: { filename, contentType }
// -> { uploadUrl, fileKey }
//
// Generates a presigned R2 upload URL. The browser uploads the file
// directly to R2 using this URL; the file never touches our server.

import { pool } from "@workspace/db";
import { requireMember } from "../middleware/requireMember";
import { callOpen, closedMessage } from "../lib/call";
import { Router } from "express";
import { uploadLimiter } from "../middleware/rateLimit";
import { randomUUID } from "crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, R2_BUCKET } from "../lib/r2";
import { EXT_FOR_TYPE } from "../lib/uploadKeys";

const router = Router();

const ALLOWED_TYPES = new Set(["image/jpeg", "image/tiff", "image/png"]);
const MAX_FILE_SIZE = 300 * 1024 * 1024; // 300MB per file

router.post("/upload-url", requireMember, uploadLimiter, async (req, res) => {
  try {
    if (!(await callOpen())) return res.status(403).json(closedMessage);
    const { filename, contentType, fileSize } = req.body ?? {};

    if (!filename || typeof filename !== "string") {
      return res.status(400).json({ error: "filename is required" });
    }
    if (!contentType || !ALLOWED_TYPES.has(contentType)) {
      return res.status(400).json({ error: "File must be JPG, TIFF, or PNG" });
    }
    if (!Number.isInteger(fileSize) || fileSize <= 0) {
      return res.status(400).json({ error: "fileSize is required" });
    }
    if (fileSize > MAX_FILE_SIZE) {
      return res.status(400).json({ error: "File exceeds 300MB limit" });
    }

    const fileKey = `incoming/${randomUUID()}.${EXT_FOR_TYPE[contentType]}`;

    const command = new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: fileKey,
      ContentType: contentType,
      ContentLength: fileSize, // signed: R2 rejects an upload whose size differs from what was declared (and checked above)
    });

    const uploadUrl = await getSignedUrl(r2, command, {
      expiresIn: 300,
      signableHeaders: new Set(["content-type"]),
    }); // 5 min

    await pool.query(
      "INSERT INTO photographer_uploads(object_key,owner_id) VALUES ($1,$2)",
      [fileKey, res.locals.member.id],
    );
    res.json({ uploadUrl, fileKey });
  } catch (err) {
    console.error("Error generating upload URL",{reference:res.getHeader("X-Request-ID"),code:"UPLOAD_LINK_FAILED"});
    res.status(500).json({ error: "Could not prepare the photo upload. Please retry.",code:"UPLOAD_LINK_FAILED" });
  }
});

export default router;
