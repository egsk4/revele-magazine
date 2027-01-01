import "../public/assets/feature-links.js";
import { SITE_URL, API_BASE, PAGES, readPublication, pageId, callClosed } from "../seo-config.js";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default async function handler(_req, res) {
  // Static pages have no reliable modified date, so no <lastmod> rather than a made-up one.
  const config = await readPublication();
  const hidden = config?.hiddenPages ?? ["mood"];
  const urls = Object.keys(PAGES).filter(p => p !== "/status" && !hidden.includes(pageId(p)) && !(p === "/submit" && callClosed(config))).map((p) => ({ loc: SITE_URL + p }));
  if (!hidden.includes("issue")) urls.push({loc: SITE_URL + "/assets/print-preview.html"});
  if (!hidden.includes("featured")) try {
    const r = await fetch(`${API_BASE}/api/featured`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const items = (await r.json()).featured || [];
      const slugs = globalThis.reveleFeatureLinks.map(items);
      for (const f of items) {
        const d = f.updatedAt || f.createdAt;
        urls.push({ loc: `${SITE_URL}/featured/${encodeURIComponent(slugs.get(String(f.id)))}`, lastmod: d ? new Date(d).toISOString() : undefined });
      }
    }
  } catch {
    // API asleep/unreachable: still serve the static pages.
  }
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  // Cache briefly so changes to page visibility are reflected promptly.
  res.setHeader("Cache-Control", "no-store");
  res.end(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`).join("\n") +
      `\n</urlset>\n`,
  );
}
