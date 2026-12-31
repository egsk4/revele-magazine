// Alternate Cloudflare deployment. Same browser origin, same first-party proxy.
// The existing Vercel deployment can stay intact during migration.
import { renderPage } from "./middleware.js";
import member from "./api/member.js";
import robots from "./api/robots.js";
import sitemap from "./api/sitemap.js";
import verify from "./api/gverify.js";
import { SITE_URL } from "./seo-config.js";
import config from "./vercel.json" with { type: "json" };

const policies = config.headers[0].headers;
async function endpoint(request, handler, file) {
  const headers = new Headers();
  let output = "";
  const res = {
    statusCode: 200,
    setHeader: (k, v) => headers.set(k, v),
    end: (v) => {
      output = v;
    },
  };
  let body;
  if (handler === member && request.method === "POST") {
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      return new Response(null, { status: 415 });
    const reader = request.body?.getReader();
    let length = 0,
      text = "";
    const decoder = new TextDecoder();
    while (reader) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 102400) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      text += decoder.decode(part.value, { stream: true });
    }
    try {
      body = JSON.parse(text + decoder.decode());
    } catch {
      return new Response(null, { status: 400 });
    }
  }
  await handler(
    {
      method: request.method,
      headers: {
        ...Object.fromEntries(request.headers),
        host: new URL(request.url).host,
      },
      query: { f: file },
      body,
    },
    res,
  );
  return new Response(output, { status: res.statusCode, headers });
}
async function route(req, env) {
  const url = new URL(req.url),
    path = url.pathname;
  if (url.origin !== SITE_URL) {
    if (
      url.hostname === new URL(SITE_URL).hostname.replace(/^www\./, "") &&
      req.method === "GET"
    )
      return Response.redirect(SITE_URL + path + url.search, 308);
    return new Response(null, { status: 404 });
  }
  if (path === "/api/member") return endpoint(req, member);
  if (!["GET", "HEAD"].includes(req.method))
    return new Response(null, { status: 405 });
  if (path === "/robots.txt") return endpoint(req, robots);
  if (path === "/sitemap.xml") return endpoint(req, sitemap);
  if (/^\/google[a-z0-9]+\.html$/i.test(path))
    return endpoint(req, verify, path.slice(1));
  if (path.startsWith("/assets/")) return env.ASSETS.fetch(req);
  if (path === "/index.html") return Response.redirect(SITE_URL + "/", 301);
  const response = await renderPage(req, (asset) =>
    env.ASSETS.fetch(new Request(asset)),
  );
  return response ?? new Response("Please retry shortly.", { status: 503 });
}
export default {
  async fetch(request, env) {
    let answer;
    try {
      answer = await route(request, env);
    } catch {
      answer = new Response(null, { status: 503 });
    }
    const result = new Response(
      request.method === "HEAD" ? null : answer.body,
      answer,
    );
    for (const { key, value } of policies) result.headers.set(key, value);
    if (new URL(request.url).pathname === "/assets/print-preview.html") {
      for (const {key,value} of config.headers[1].headers) result.headers.set(key,value);
    }
    if (!result.headers.has("Cache-Control"))
      result.headers.set("Cache-Control", "no-store");
    return result;
  },
};
