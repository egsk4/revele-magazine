import { allowedOrigin, validJson } from "./lib/requestPolicy";
import { AuthBusy } from "./lib/memberAuth";
import {
  adminTraffic,
  assetTraffic,
  privateTraffic,
} from "./middleware/rateLimit";
import { requireAdmin } from "./middleware/requireAdmin";
import express, {
  type Express,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
app.disable("x-powered-by");
app.set(
  "env",
  process.env.NODE_ENV === "development" ? "development" : "production",
);
// Mount access checks with the same case handling as the nested Express routers.
app.use((_req, res, next) => {
  res.set({
    "Content-Security-Policy":
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cache-Control": "private, no-store",
  });
  next();
});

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
          url: req.url
            ?.split("?")[0]
            ?.replace(/^\/api\/track\/.*/, "/api/track/[redacted]"),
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
app.use(
  cors({
    origin(origin, callback) {
      if (allowedOrigin(origin, app.get("env") === "development"))
        return callback(null, true);
      callback(new Error("CORS: denied"));
    },
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    maxAge: 600,
  }),
);
app.use("/api/admin", adminTraffic, (req, res, next) => {
  if (req.method === "POST" && req.path === "/login") return next();
  return requireAdmin(req, res, next);
});
app.use(["/api/members", "/api/upload-url", "/api/submit"], privateTraffic);
app.use("/api/site-images", assetTraffic);
app.use((req, res, next) => {
  const hasBody =
    req.headers["transfer-encoding"] ||
    Number(req.headers["content-length"]) > 0;
  if (
    hasBody &&
    req.path !== "/api/admin/site-images" &&
    !req.is("application/json")
  )
    return res.status(415).json({ error: "Send JSON." });
  next();
});
// A full publication may contain several pages of multilingual copy.
app.use("/api/admin/settings", express.json({ limit: "384kb" }));
app.use(express.json());
app.use((req, res, next) => {
  if (
    req.body !== undefined &&
    (!req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      !validJson(req.body))
  )
    return res.status(400).json({ error: "Invalid request fields." });
  next();
});

app.use("/api", router);

// A rejected CORS origin (or any thrown error) gets a plain JSON reply, not an HTML stack page.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AuthBusy)
    return void res
      .status(503)
      .json({ error: "Sign-in is busy. Please try again shortly." });
  if ("type" in err && err.type === "entity.parse.failed")
    return void res.status(400).json({ error: "Invalid JSON." });
  if ("type" in err && err.type === "entity.too.large") {
    res.status(413).json({
      error: "Upload too large. Choose a smaller file or shorten the text.",
    });
    return;
  }
  res.status(err.message.startsWith("CORS:") ? 403 : 500).json({
    error: err.message.startsWith("CORS:")
      ? "Origin not allowed"
      : "Server error",
  });
});

export default app;
