import { SITE_URL, PRIVATE_PATHS } from "../seo-config.js";

export default function handler(_req, res) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600");
  res.end(
    ["User-agent: *", "Allow: /", ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`), "", `Sitemap: ${SITE_URL}/sitemap.xml`, ""].join("\n"),
  );
}
