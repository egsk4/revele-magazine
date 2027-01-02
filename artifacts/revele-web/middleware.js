import "./public/assets/feature-links.js";
import { randomUUID } from "node:crypto";
// Vercel Routing Middleware.
// Runs on every page request (not on /assets/* or files with an extension —
// see the matcher below) and rewrites the static index.html's <title> and
// og:/twitter: meta tags to match the page actually being requested, so link
// previews in iMessage, WhatsApp, Slack, X, etc. show the right thing instead
// of always showing the homepage.
//
// Plain JavaScript on purpose: Vercel's built-in TypeScript compiler for
// Routing Middleware does not reliably resolve monorepo tsconfig setups
// (extends/references pointing outside this folder), which was causing a
// silent "middleware.ts: Emit skipped" build failure with no diagnostic
// text. Shipping this as .js sidesteps that step entirely.

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!api/|assets/|.*\\.[^/]+$).*)"],
};

import { SITE_URL, API_BASE, ORG, PAGES, PRIVATE_PATHS, readPublication, pageId, callClosed } from "./seo-config.js";

const DEFAULT_IMAGE_PATH = "/assets/issue-01-cover.jpg";

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// String replacement, not a pattern: a series title containing $& or $' must not be treated as a special code.
const rep = (html, find, text) => html.replace(find, () => text);

function injectMeta(html, meta) {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description.slice(0, 200));

  html = rep(html, /<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`);
  html = rep(html,
    /<meta name="description" content="[\s\S]*?">/,
    `<meta name="description" content="${safeDesc}">`,
  );
  html = rep(html,
    /<meta property="og:title" content="[\s\S]*?">/,
    `<meta property="og:title" content="${safeTitle}">`,
  );
  html = rep(html,
    /<meta property="og:description" content="[\s\S]*?">/,
    `<meta property="og:description" content="${safeDesc}">`,
  );
  html = rep(html,
    /<meta property="og:image" content="[\s\S]*?">/,
    `<meta property="og:image" content="${escapeHtml(meta.image)}">`,
  );
  html = rep(html,
    /<meta property="og:url" content="[\s\S]*?">/,
    `<meta property="og:url" content="${escapeHtml(meta.url)}">`,
  );
  html = rep(html,
    /<meta name="twitter:title" content="[\s\S]*?">/,
    `<meta name="twitter:title" content="${safeTitle}">`,
  );
  html = rep(html,
    /<meta name="twitter:description" content="[\s\S]*?">/,
    `<meta name="twitter:description" content="${safeDesc}">`,
  );
  html = rep(html,
    /<meta name="twitter:image" content="[\s\S]*?">/,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}">`,
  );
  const head = [
    `<link rel="canonical" href="${escapeHtml(meta.url)}">`,
    meta.noindex ? '<meta name="robots" content="noindex, nofollow">' : "",
    process.env.GOOGLE_SITE_VERIFICATION
      ? `<meta name="google-site-verification" content="${escapeHtml(process.env.GOOGLE_SITE_VERIFICATION)}">`
      : "",
    meta.jsonLd ? `<script type="application/ld+json">${JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c")}</script>` : "",
  ].join("\n");
  return rep(html, "</head>", `${head}\n</head>`);
}

function jsonLd(path, title, description, extra, logo) {
  const url = SITE_URL + (path === "/" ? "/" : path);
  const org = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: ORG.name,
    url: `${SITE_URL}/`,
    logo: logo || `${SITE_URL}/assets/revele-logo-email.png`,
    founder: { "@type": "Person", name: ORG.founder },
    sameAs: [ORG.instagram],
    contactPoint: { "@type": "ContactPoint", contactType: "editorial", email: ORG.email },
  };
  const site = { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: ORG.name, publisher: { "@id": org["@id"] } };
  const page = { "@type": "WebPage", "@id": `${url}#webpage`, url, name: title, description, isPartOf: { "@id": site["@id"] }, about: { "@id": org["@id"] } };
  const crumbs = [{ name: "Home", url: `${SITE_URL}/` }];
  if (path !== "/") crumbs.push(...(extra?.crumbs || [{ name: title.split(" — ")[0], url }]));
  const breadcrumb = {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
  };
  return { "@context": "https://schema.org", "@graph": [org, site, page, breadcrumb, ...(extra?.nodes || [])] };
}

// Pages synthesized here may not pass through static response headers.
// scripts/security.test.mjs checks these against vercel.json.
const htmlHeaders = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https://revele-magazine.onrender.com https://*.r2.cloudflarestorage.com; connect-src 'self' https://revele-magazine.onrender.com https://*.r2.cloudflarestorage.com; worker-src 'self' blob:; upgrade-insecure-requests",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store"
};

const errorPage = (status, code, title, body) => {
  const reference = randomUUID();
  const message = {event:"page_error",status,code,reference};
  if (status >= 500) console.error(JSON.stringify(message));
  else console.info(JSON.stringify(message));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — RÉVÈLE</title><meta name="robots" content="noindex"><style>:root{color-scheme:dark light}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#f5f5f7;font-family:system-ui,sans-serif;text-align:center}main{padding:2rem;max-width:32rem}a{color:#c8a06a}h1{font:400 clamp(2rem,8vw,4.5rem)/1 Georgia,serif;margin:1rem 0}small{display:block;margin-top:2rem;color:#b0b0b0;overflow-wrap:anywhere}nav{display:flex;justify-content:center;gap:1.5rem;flex-wrap:wrap} @media(prefers-color-scheme:light){body{background:#f5f5f7;color:#1a1a1a}a,small{color:#76572a}}</style></head><body><main><p>RÉVÈLE / ${status}</p><h1>${title}</h1><p>${body}</p><nav><a href="/">Home</a><a href="/issues">Issues</a><a href="/contact">Contact</a></nav><small>${code} · Ref: ${reference}</small></main></body></html>`;
  return new Response(html,{status,headers:{...htmlHeaders,"X-Request-ID":reference,...(status===503?{"Retry-After":"15"}:{})}});
};
const notFound = (featured=false) => featured
  ? errorPage(404,"FEATURE_NOT_FOUND","Feature unavailable","This story may have moved or is no longer published.")
  : errorPage(404,"PAGE_NOT_FOUND","Page not found","This address does not match a page in RÉVÈLE.");
const unavailable = () => errorPage(503,"FEATURE_TEMPORARILY_UNAVAILABLE","Please try again","The editorial service is temporarily unavailable. Your account and submissions are unaffected.");
const htmlResponse = (html) =>
  new Response(html, { headers: htmlHeaders });

export default function middleware(request){ return renderPage(request,fetch); }
export async function renderPage(request,readAsset) {
  const url = new URL(request.url);
  // One 301 straight to the canonical form (no chains): strip trailing slashes.
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    const clean = url.pathname.replace(/\/+$/, "") || "/";
    const host = new URL(SITE_URL).host;
    const target = url.host === host || url.host === host.replace(/^www\./, "") ? SITE_URL : url.origin; // previews stay on their own URL
    return Response.redirect(target + clean + url.search, 301);
  }
  const path = url.pathname;
  if (path === "/account") return Response.redirect(new URL("/status",url.origin),307);
  const featuredMatch = path.match(/^\/featured\/([^/]+)$/);

  if (!Object.hasOwn(PAGES,path) && !PRIVATE_PATHS.includes(path) && !featuredMatch) return notFound();

  const shell = Promise.resolve().then(()=>readAsset(new URL("/index.html", url.origin)))
    .then(r=>r.ok?r.text():undefined).catch(()=>undefined);
  const publication = PRIVATE_PATHS.includes(path) ? null : await readPublication();
  const hidden = publication?.hiddenPages ?? [];
  const id = pageId(path);
  const fallback = Object.keys(PAGES).find(p => !hidden.includes(pageId(p)));
  if (hidden.includes(id) && (path !== "/" || fallback)) {
    return Response.redirect(new URL(fallback || "/", url.origin),307);
  }
  const site = publication?.site || {};
  const logo = site.media?.logo?.file ? API_BASE + "/api/site-images/" + site.media.logo.file : undefined;
  const defaultImage = site.media?.share?.file
      ? API_BASE + "/api/site-images/" + site.media.share.file : SITE_URL + DEFAULT_IMAGE_PATH;
  let html = await shell;
  if (!html) return undefined; // retain Vercel fallback

  // Preload the actual cover on Home. All other photographs wait until their
  // section is visible, including the original cover when it has been replaced.
  if (path === "/" && publication && fallback) {
    const cover = "/assets/issue-01-print-cover.jpg";
    html = rep(html, "</head>", `<link rel="preload" as="image" href="${escapeHtml(cover)}" fetchpriority="high"></head>`);
  }
  const canonical = SITE_URL + path;
  if(publication) {
    const initial = JSON.stringify(publication).replace(/</g,"\\u003c");
    html = rep(html, "</head>", '<script type="application/json" id="initial-publication">'+initial+'</script></head>');
  }

  if (PRIVATE_PATHS.includes(path)) {
    return htmlResponse(
      injectMeta(html, { title: "Admin — Révèle", description: "Private area.", image: defaultImage, url: canonical, noindex: true }),
    );
  }

  if (featuredMatch) {
    try {
      const id = decodeURIComponent(featuredMatch[1]); // a malformed %-escape throws: fall back to the generic page below
      const listRes = await fetch(`${API_BASE}/api/featured`, { signal: AbortSignal.timeout(5000) });
      if (listRes.ok) {
        const items = (await listRes.json()).featured || [];
        const item = globalThis.reveleFeatureLinks.find(items,id);
        if (!item) return notFound(true);
        const slug = globalThis.reveleFeatureLinks.map(items).get(String(item.id));
        const canonicalPath = "/featured/" + encodeURIComponent(slug);
        if (path !== canonicalPath) return Response.redirect(SITE_URL + canonicalPath + url.search, 301);
        const title = `${item.series} — Révèle`;
        const description = (item.story || "").trim() || `By ${item.photographer}, featured in Révèle.`;
        const image = (item.imageUrls && item.imageUrls[0]) || defaultImage;
        const article = {
          "@type": "Article",
          "@id": `${canonical}#article`,
          headline: item.series,
          author: { "@type": "Person", name: item.photographer },
          publisher: { "@id": `${SITE_URL}/#organization` },
          mainEntityOfPage: { "@id": `${canonical}#webpage` },
          ...(item.createdAt && { datePublished: new Date(item.createdAt).toISOString() }),
          ...(item.updatedAt && { dateModified: new Date(item.updatedAt).toISOString() }),
        };
        const ld = jsonLd(path, title, description.slice(0, 200), {
          nodes: [article],
          crumbs: [{ name: "Featured", url: `${SITE_URL}/featured` }, { name: item.series, url: canonical }],
        },logo);
        return htmlResponse(injectMeta(html, { title, description, image, url: canonical, jsonLd: ld }));
      }
    } catch (error) {
      if(error instanceof URIError) return notFound(true);
    }
    return unavailable();

  }

  const meta = {...PAGES[path]};
  if(site.titles?.[id])meta.title=site.titles[id];
  if(site.descriptions?.[id])meta.description=site.descriptions[id];
  if (callClosed(publication) && id === "submit") {
    meta.title = "Submissions closed — RÉVÈLE";
    meta.description = "Second Skin, Issue 02, is in development. Check the editorial brief for updates.";
  }
  if(!fallback){meta.title="Révèle";meta.description="The magazine is offline.";}
  return htmlResponse(
    injectMeta(html, {
      title: meta.title,
      noindex: !fallback || path === "/status" || (id==="submit" && callClosed(publication)),
      description: meta.description,
      image: path === "/issues" ? SITE_URL + "/assets/issue-01-print-cover.jpg" : defaultImage,
      url: canonical,
      jsonLd: jsonLd(path, meta.title, meta.description, path === "/issues" ? { nodes: [{ "@type": "PublicationIssue", "@id": SITE_URL + "/issues#issue", name: "The First Gaze", issueNumber: "01", isAccessibleForFree: true, description: "A 48-page fashion and photography magazine featuring nine photographers.", image: SITE_URL + "/assets/issue-01-print-cover.jpg", publisher: { "@id": SITE_URL + "/#organization" }, url: SITE_URL + "/issues", isPartOf: { "@type": "Periodical", name: "RÉVÈLE" } }] } : undefined,logo),
    }),
  );
}
