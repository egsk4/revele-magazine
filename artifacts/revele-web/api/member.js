// The browser stays on the magazine origin, including on Safari with cross-site
// cookies disabled. Only this fixed list of API operations may receive a session.
import { randomUUID } from "node:crypto";
import { API_BASE, SITE_URL } from "../seo-config.js";
const operations = {
  signup: "members/signup",
  login: "members/login",
  recover: "members/recover",
  session: "members/session",
  logout: "members/logout",
  password: "members/password",
  detail: "members/detail",
  photo: "members/photo",
  request: "members/request",
  claim: "members/claim",
  upload: "upload-url",
  submit: "submit",
  receipt:"members/receipt",
  draftKey:"members/draft-key",
};
const COOKIE = "__Host-revele_session";
const valid = /^[a-zA-Z0-9_-]{43}$/;
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const reference = randomUUID();
  const send = (status, value) => {
    if (status >= 400) {
      const ref = typeof value.requestId==="string" && /^[a-f0-9-]{36}$/i.test(value.requestId) ? value.requestId : reference;
      const code = typeof value.code==="string" && /^[A-Z_0-9]{1,64}$/.test(value.code) ? value.code : ({400:"INVALID_REQUEST",401:"AUTH_REQUIRED",403:"ACCESS_DENIED",404:"NOT_FOUND",405:"METHOD_NOT_ALLOWED",409:"CONFLICT",429:"RATE_LIMITED",502:"UPSTREAM_ERROR",503:"SERVICE_UNAVAILABLE"}[status] || "REQUEST_FAILED");
      value={...value,code,requestId:ref};
      res.setHeader("X-Request-ID",ref);
      const message=JSON.stringify({event:"member_proxy_error",status,code,reference:ref});
      if(status>=500)console.error(message);else console.info(message);
    }
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(value));
  };
  if (req.method !== "POST") return send(405, { error: "Use POST." });
  const h = req.headers;
  const trusted = new URL(SITE_URL);
  if (
    h.origin !== trusted.origin ||
    h.host !== trusted.host ||
    h["x-revele-client"] !== "member" ||
    (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin") ||
    !/^application\/json\b/i.test(h["content-type"] || "")
  )
    return send(403, { error: "Sign in at " + trusted.host + "." });
  const action = req.body?.action;
  if (typeof action !== "string" || !Object.hasOwn(operations, action))
    return send(400, { error: "Invalid action." });
  const value = (h.cookie || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(COOKIE + "="))
    ?.slice(COOKIE.length + 1);
  const session = value && valid.test(value) ? value : null;
  const cookie = (token) =>
    res.setHeader(
      "Set-Cookie",
      COOKIE +
        "=" +
        token +
        "; Path=/; Max-Age=" +
        (token ? 2592000 : 0) +
        "; HttpOnly; Secure; SameSite=Lax",
    );
  if (action === "logout") cookie("");
  const publicAction = ["login", "signup", "recover"].includes(action);
  if (!session && !publicAction) {
    if (action === "session") return send(200, { member: null });
    if (action === "logout") return send(200, { success: true });
    return send(401, { error: "Sign in to continue." });
  }
  try {
    const { action: _, ...body } = req.body;
    const response = await fetch(API_BASE + "/api/" + operations[action], {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session && !publicAction
          ? { Authorization: "Member " + session }
          : {}),
      },
      body: JSON.stringify(body),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(40000),
    });
    const data = await response.json().catch(() => null);
    if (!data)
      return send(502, {
        error: "Account service unavailable. Try again shortly.",
      });
    const { sessionToken, ...safe } = data;
    if (response.ok && (publicAction || action === "password")) {
      if (!valid.test(sessionToken || ""))
        return send(502, { error: "Unable to start your session." });
      cookie(sessionToken);
    }
    if (response.status === 401 && !publicAction) cookie("");
    if (action === "session" && response.status === 401)
      return send(200, { member: null });
    const retryAfter = response.headers.get("Retry-After");
    if (retryAfter && /^\d{1,5}$/.test(retryAfter))res.setHeader("Retry-After",retryAfter);
    return send(response.status, safe);
  } catch {
    return send(503, { error: "Could not reach your account. Please retry." });
  }
}
