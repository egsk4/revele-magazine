// Usage: node scripts/seo-audit.mjs [baseUrl]   (default: SITE_URL or https://www.revelemagazine.com)
// Crawls /sitemap.xml and checks every listed page. Exit code 1 if any check fails.
const base = (process.argv[2] || process.env.SITE_URL || "https://www.revelemagazine.com").replace(/\/+$/, "");
const res = { pass: [], fail: [], warn: [] };
const ok = (m) => res.pass.push(m);
const bad = (m, fix) => res.fail.push(`${m}${fix ? `  → fix: ${fix}` : ""}`);
const warn = (m) => res.warn.push(m);
const get = async (p, opts) => fetch(p.startsWith("http") ? p : base + p, { redirect: "manual", ...opts });
const attr = (tag, name) => (tag.match(new RegExp(`${name}=["']([^"']*)["']`, "i")) || [])[1];

// robots + sitemap
let sitemapUrl;
{
  const r = await get("/robots.txt");
  const t = r.ok ? await r.text() : "";
  if (!r.ok) bad(`robots.txt returned ${r.status}`, "serve /robots.txt");
  else {
    ok("robots.txt reachable");
    const m = t.match(/^Sitemap:\s*(\S+)/im);
    m ? ok(`robots.txt references sitemap (${m[1]})`) : bad("robots.txt has no Sitemap line");
    sitemapUrl = m?.[1];
    /^Disallow:\s*\/\s*$/im.test(t) ? bad("robots.txt blocks the entire site") : ok("robots.txt does not block the whole site");
    /^Disallow:\s*\/admin/im.test(t) ? warn("robots.txt blocks /admin, so Google cannot read its noindex tag") : ok("robots.txt leaves /admin crawlable so its noindex is seen");
  }
}
let pages = [];
{
  const r = await get("/sitemap.xml");
  if (!r.ok) bad(`sitemap.xml returned ${r.status}`, "serve /sitemap.xml");
  else {
    const x = await r.text();
    /xml/.test(r.headers.get("content-type") || "") ? ok("sitemap.xml content-type is XML") : warn("sitemap.xml content-type is not XML");
    pages = [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    pages.length ? ok(`sitemap lists ${pages.length} URLs`) : bad("sitemap is empty");
    pages.some((u) => /\/admin/.test(u)) ? bad("sitemap lists /admin") : ok("sitemap excludes /admin");
    if (sitemapUrl && new URL(sitemapUrl).pathname !== "/sitemap.xml") warn("robots Sitemap path differs from /sitemap.xml");
  }
}

// pages (fetch via base so the audit also works against a local server)
const titles = new Map(), descs = new Map();
for (const u of pages) {
  const path = new URL(u).pathname;
  const r = await get(path);
  const tag = `[${path}]`;
  if (r.status !== 200) { bad(`${tag} status ${r.status}`, "sitemap URLs must return 200"); continue; }
  const h = await r.text();
  const title = (h.match(/<title>([\s\S]*?)<\/title>/) || [])[1]?.trim();
  const desc = attr((h.match(/<meta name="description"[^>]*>/) || [""])[0], "content");
  title ? ok(`${tag} has title`) : bad(`${tag} missing <title>`);
  if (title && title.length > 70) warn(`${tag} title is ${title.length} chars (>70)`);
  desc ? ok(`${tag} has meta description`) : bad(`${tag} missing meta description`);
  if (desc && desc.length > 200) warn(`${tag} description is ${desc.length} chars (>200)`);
  if (title) titles.set(title, [...(titles.get(title) || []), path]);
  if (desc) descs.set(desc, [...(descs.get(desc) || []), path]);
  const canon = attr((h.match(/<link rel="canonical"[^>]*>/) || [""])[0], "href");
  if (!canon) bad(`${tag} missing canonical`);
  else if (canon !== u) bad(`${tag} canonical ${canon} ≠ sitemap URL ${u}`);
  else ok(`${tag} canonical matches sitemap`);
  /<meta name="robots"[^>]*noindex/i.test(h) ? bad(`${tag} is noindex but listed in sitemap`) : ok(`${tag} indexable`);
  ["og:title", "og:description", "og:image", "og:url"].forEach((p) => h.includes(`property="${p}"`) || bad(`${tag} missing ${p}`));
  h.includes('name="twitter:card"') || bad(`${tag} missing twitter:card`);
  // JSON-LD
  const lds = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!lds.length) bad(`${tag} no JSON-LD`);
  for (const m of lds) {
    try {
      const j = JSON.parse(m[1]);
      const types = (j["@graph"] || [j]).map((n) => n["@type"]);
      ["Organization", "WebSite", "WebPage", "BreadcrumbList"].every((t) => path === "/" && t === "BreadcrumbList" ? true : types.includes(t))
        ? ok(`${tag} JSON-LD valid (${types.join(", ")})`) : bad(`${tag} JSON-LD missing a core type (${types.join(", ")})`);
    } catch { bad(`${tag} JSON-LD is not valid JSON`); }
  }
  // Only the visible page's content counts: the SPA keeps every page in the HTML, hidden via CSS.
  const markup = h.replace(/<script[\s\S]*?<\/script>/g, ""); // ignore JS template strings
  const h1s = (markup.match(/<h1[\s>]/g) || []).length;
  h1s ? ok(`${tag} has an H1`) : bad(`${tag} no H1`);
  const levels = [...markup.matchAll(/<h([1-6])[\s>]/g)].map((m) => +m[1]);
  levels.some((l, i) => i && l > levels[i - 1] + 1) ? warn(`${tag} heading levels skip a step (e.g. h1 → h3)`) : ok(`${tag} heading order is logical`);
  if (h1s > 1) warn(`${tag} HTML has ${h1s} <h1> (one per hidden SPA section; only one is visible per page)`);
  for (const img of markup.match(/<img\b[^>]*>/g) || []) {
    if (!/\balt=/.test(img)) bad(`${tag} image without alt: ${img.slice(0, 80)}`);
  }
  // internal links
  if (path === "/") {
    const hrefs = new Set([...h.matchAll(/href="(\/[^"#?]*)"/g)].map((m) => m[1]));
    for (const l of hrefs) { const lr = await get(l); if (lr.status >= 400) bad(`broken internal link ${l} (${lr.status})`); }
    // images
    for (const src of new Set([...h.matchAll(/<img[^>]+src="(\/[^"]+)"/g)].map((m) => m[1]))) {
      const ir = await get(src); if (!ir.ok) bad(`broken image ${src} (${ir.status})`);
    }
  }
}
for (const [what, m] of [["title", titles], ["description", descs]])
  for (const [v, ps] of m) ps.length > 1 ? bad(`duplicate ${what} on ${ps.join(", ")}`) : 0;
[...titles.values(), ...descs.values()].some((ps) => ps.length > 1) || ok("no duplicate titles/descriptions");

// status codes
const nf = await get("/definitely-not-a-page");
nf.status === 404 ? ok("unknown URL returns HTTP 404") : bad(`unknown URL returns ${nf.status}, expected 404`);
const ts = await get("/about/");
ts.status === 301 && /\/about$/.test(ts.headers.get("location") || "") ? ok("trailing slash 301s to clean URL") : bad(`/about/ returned ${ts.status}, expected 301 to /about`);
const adm = await (await get("/admin")).text();
/noindex/.test(adm) ? ok("/admin is noindex") : bad("/admin is not noindex");

console.log(`SEO audit for ${base}\n`);
for (const [k, label] of [["fail", "FAILED"], ["warn", "WARNINGS"]]) if (res[k].length) console.log(`${label} (${res[k].length})\n` + [...new Set(res[k])].map((x) => "  ✗ " + x).join("\n") + "\n");
console.log(`PASSED (${res.pass.length})\n` + [...new Set(res.pass)].slice(0, 12).map((x) => "  ✓ " + x).join("\n") + (res.pass.length > 12 ? "\n  …" : ""));
console.log(`\nSummary: ${res.pass.length} passed, ${res.fail.length} failed, ${res.warn.length} warnings`);
process.exit(res.fail.length ? 1 : 0);
