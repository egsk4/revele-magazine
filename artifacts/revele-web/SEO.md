# SEO & Google indexing

Sitemap: `https://www.revelemagazine.com/sitemap.xml` · Robots: `https://www.revelemagazine.com/robots.txt`

## How it works
- `middleware.js` injects per page: unique title/description, canonical, Open Graph/Twitter, JSON-LD (Organization, WebSite, WebPage, BreadcrumbList; Article for `/featured/:id`), the Search Console meta tag, and `noindex` on `/admin`. Unknown URLs get a real HTTP 404; `/about/` 301s to `/about`.
- `api/sitemap.js` (served at `/sitemap.xml`) lists the pages in `seo-config.js` plus every published featured item with its real `updatedAt` as `lastmod`. New featured items appear automatically (cached 1h).
- `api/robots.js` (served at `/robots.txt`) allows everything except `/admin` and points to the sitemap.
- Page titles/descriptions live in `seo-config.js`. Add a new public page there and it is in the sitemap too.

## Environment variables (Vercel → Project → Settings → Environment Variables)
| Name | Purpose |
|---|---|
| `SITE_URL` | Canonical origin (default `https://www.revelemagazine.com`) |
| `API_BASE` | API origin (default the Render URL) |
| `GOOGLE_SITE_VERIFICATION` | Token for the meta-tag method (the `content` value Google gives you) |
| `GOOGLE_VERIFICATION_FILE` | Filename for the HTML-file method, e.g. `google1a2b3c.html` |
| `ORG_INSTAGRAM`, `ORG_EMAIL` | Optional Organization schema overrides |

## Connect Google Search Console (needs your Google account)
1. Go to search.google.com/search-console → Add property → **URL prefix** → `https://www.revelemagazine.com/`.
2. Choose **HTML tag**, copy the `content="…"` value, set it as `GOOGLE_SITE_VERIFICATION` on Vercel, redeploy, then click Verify. (Or choose **HTML file**, set `GOOGLE_VERIFICATION_FILE` to the file name, redeploy, Verify.)
3. Sitemaps → submit `sitemap.xml`.
4. URL Inspection → paste the homepage → Request indexing.

## Audit
`pnpm --filter @workspace/revele-web seo:audit -- https://www.revelemagazine.com` (or `node artifacts/revele-web/scripts/seo-audit.mjs <url>`). Exit code 1 on failures.

## Google Business Profile
Révèle is an online magazine with no public storefront or service area, so it generally isn't eligible. We deliberately use `Organization`, not `LocalBusiness`, and add no address/phone/hours. If you ever get a public venue, add those to the Organization schema and create the profile at business.google.com (Google verifies by postcard/phone/video).

## Known limitations
- The site is one HTML file with all pages in it; each URL shows one page via JS. Googlebot renders JS, but the raw HTML has 11 `<h1>` (one per hidden section). Fully fixing that means server-rendering each page.
- The audit's og:image for featured items uses a signed, expiring storage URL.
