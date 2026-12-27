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
      `UPDATE photographer_sessions s SET last_seen_at=now()
      FROM photographers p WHERE p.id=s.owner_id AND p.auth_epoch=s.auth_epoch
      AND s.digest=$1 AND s.expires_at>now() AND s.last_seen_at>now()-interval '30 minutes'
      RETURNING p.id,p.username,p.created_at AS "joined"`,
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
