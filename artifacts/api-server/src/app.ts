import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

// Trust Render's reverse proxy so express-rate-limit and req.ip correctly read the real client IP
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          // /api/track/<email> would put personal data in the logs
          url: req.url?.split("?")[0]?.replace(/^\/api\/track\/.*/, "/api/track/[redacted]"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
// Only these origins may call the API from a browser. Vercel preview
// deployments get a fresh *.vercel.app URL per branch, so those are
// allowed via pattern match rather than listed individually. Anything
// else (curl, server-to-server, Postman) isn't affected by CORS at all,
// this only blocks browser-based requests from other websites.
const ALLOWED_ORIGINS = [
  "https://www.revelemagazine.com",
  "https://revelemagazine.com",
];
const VERCEL_PREVIEW_PATTERN = /^https:\/\/[a-z0-9-]+\.vercel\.app$/;
const isDev = process.env["NODE_ENV"] !== "production";

app.use(
  cors({
    origin(origin, callback) {
      // No Origin header at all means it's not a cross-site browser request
      // (curl, server-to-server calls, same-origin requests) — always allow.
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      if (VERCEL_PREVIEW_PATTERN.test(origin)) return callback(null, true);
      if (isDev && /^https?:\/\/localhost(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
  }),
);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});
// A full publication may contain several pages of multilingual copy.
app.use("/api/admin/settings",express.json({limit:"384kb"}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// A rejected CORS origin (or any thrown error) gets a plain JSON reply, not an HTML stack page.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if ("type" in err && err.type === "entity.too.large") {
    res.status(413).json({error:"Upload too large. Choose a smaller file or shorten the text."});
    return;
  }
  res.status(err.message.startsWith("CORS:") ? 403 : 500).json({ error: err.message.startsWith("CORS:") ? "Origin not allowed" : "Server error" });
});

export default app;
