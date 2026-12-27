// PATH IN YOUR REPO: artifacts/api-server/src/middleware/rateLimit.ts
//
// Rate limiters for public-facing endpoints.

import { rateLimit } from "express-rate-limit";

// General public read/write endpoints: settings, count, featured-public, track, newsletter, submit
// 200 requests per 15 minutes per IP — generous for real visitors and page polling,
// tight enough to block scripted abuse
export const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again later." },
});

// File upload URL generation: needs a much higher ceiling since one submission
// can legitimately make 6-20 requests (one per image) in a short burst
export const memberWriteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  keyGenerator: (_req, res) => res.locals.member.id,
  legacyHeaders: false,
  message: { error: "Too many submission attempts. Try again later." },
});
export const uploadLimiter = rateLimit({
  keyGenerator: (_req, res) => res.locals.member.id,
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many upload requests. Please try again later." },
});

// Admin login: 5 attempts per 15 minutes per IP — brute-force protection
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again later." },
});

// Submit and newsletter signup each post to Discord and the database, so they get a tight cap.
export const writeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again later." },
});

// Apply before parsing bodies or doing session queries. The account proxy
// shares its egress IP, so use a separate owner limit for private operations.
const budget = (limit: number) =>
  rateLimit({
    limit,
    windowMs: 60000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again shortly." },
  });
export const privateTraffic = budget(900);
export const adminTraffic = budget(240);
export const assetTraffic = budget(240);
export const memberReadLimiter = rateLimit({
  windowMs: 60000,
  limit: 90,
  keyGenerator: (_req, res) => res.locals.member.id,
  legacyHeaders: false,
  standardHeaders: true,
  message: { error: "Too many account requests. Please try again shortly." },
});
