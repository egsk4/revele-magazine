// Shared by the editorial browser and Vercel SEO routes.
(() => {
  const slugify = value => String(value || "").normalize("NFKD")
    .replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 140).replace(/-+$/g, "");
  const base = item => [slugify(item.series), slugify(item.photographer)].filter(Boolean).join("-") || "editorial";
  function map(items) {
    const used = new Set(items.map(f => String(f.id)));
    const result = new Map();
    for (const f of [...items].sort((a,b) => String(a.id).localeCompare(String(b.id)))) {
      const root = base(f);
      let slug = root, n = 2;
      while (used.has(slug)) slug = root + "-" + n++;
      used.add(slug);
      result.set(String(f.id), slug);
    }
    return result;
  }
  const find = (items, ref) => items.find(f => String(f.id) === ref) || items.find(f => map(items).get(String(f.id)) === ref);
  globalThis.reveleFeatureLinks = {map, find};
})();
