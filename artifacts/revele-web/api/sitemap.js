import { SITE_URL, API_BASE, PAGES } from "../seo-config.js";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default async function handler(_req, res) {
  // Static pages have no reliable modified date, so no <lastmod> rather than a made-up one.
  let apiOk = false;
  const urls = Object.keys(PAGES).map((p) => ({ loc: SITE_URL + p }));
  try {
    const r = await fetch(`${API_BASE}/api/featured`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      apiOk = true;
      for (const f of (await r.json()).featured || []) {
        const d = f.updatedAt || f.createdAt;
        urls.push({ loc: `${SITE_URL}/featured/${encodeURIComponent(f.id)}`, lastmod: d ? new Date(d).toISOString() : undefined });
      }
    }
  } catch {
    // API asleep/unreachable: still serve the static pages.
  }
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  // If the API was asleep, cache briefly so the missing featured pages come back soon.
  res.setHeader("Cache-Control", apiOk ? "public, s-maxage=3600, stale-while-revalidate=86400" : "public, s-maxage=60");
  res.end(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`).join("\n") +
      `\n</urlset>\n`,
  );
}
