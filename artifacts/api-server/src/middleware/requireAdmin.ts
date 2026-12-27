import type { Request, Response, NextFunction } from "express";
import { pool } from "@workspace/db";
import { digest } from "../lib/memberAuth";

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  res.set("Cache-Control", "private, no-store");
  if (res.locals.editorialSession) return next();
  const token = req.headers.authorization?.match(
    /^Bearer ([a-zA-Z0-9_-]{43})$/,
  )?.[1];
  if (token) {
    const hash = digest(token);
    const { rows } = await pool.query(
      `UPDATE editorial_sessions s SET last_seen_at=CASE WHEN $2 THEN s.last_seen_at ELSE now() END
      FROM editorial_account a WHERE a.id=1 AND a.revision=s.revision
      AND s.digest=$1 AND s.expires_at>now() AND s.last_seen_at>now()-interval '30 minutes'
      RETURNING s.digest`,
      // Ignore the automatic Discord receipt refresh on the alerts tab.
      [hash, req.method === "GET" && req.path === "/submission-alerts"],
    );
    if (rows.length) {
      res.locals.editorialSession = hash;
      return next();
    }
  }
  res.status(401).json({ error: "Unauthorized" });
}
