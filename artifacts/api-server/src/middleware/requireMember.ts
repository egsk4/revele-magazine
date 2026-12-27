import type { Request, Response, NextFunction } from "express";
import { pool } from "@workspace/db";
import { digest } from "../lib/memberAuth";

export async function requireMember(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  res.set("Cache-Control", "private, no-store");
  const raw = req.headers.authorization?.match(
    /^Member ([a-zA-Z0-9_-]{43})$/,
  )?.[1];
  if (raw) {
    const hash = digest(raw);
    const { rows } = await pool.query(
      `SELECT p.id,p.username,p.created_at AS "joined" FROM photographer_sessions s
     JOIN photographers p ON p.id=s.owner_id AND p.auth_epoch=s.auth_epoch WHERE s.digest=$1 AND s.expires_at>now()`,
      [hash],
    );
    if (rows[0]) {
      res.locals.member = rows[0];
      res.locals.sessionDigest = hash;
      return next();
    }
  }
  res.status(401).json({ error: "Sign in to access your submissions." });
}
