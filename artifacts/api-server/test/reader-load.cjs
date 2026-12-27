// Only called from access.cjs with an ephemeral, loopback-only test server.
module.exports = async (pg, origin, admin) => {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
    throw Error("Local fixture only");
  await pg.exec(`CREATE TABLE featured(id text primary key,series text,photographer text,instagram text,issue text,story text,credits text,status text,submission_id text,images text[],sort_order integer,created_at timestamptz,updated_at timestamptz);
    INSERT INTO featured(id,status,submission_id) VALUES('story','published','private-id'),('hidden','draft','hidden-id');
    UPDATE featured SET images=ARRAY['featured/7891d300-2bf9-425c-a18f-a5d018a06de2.jpg'] WHERE id='story'`);
  const paths = [
    "settings",
    "count",
    "home-picks",
    "featured",
    "featured/story",
    "site-images/7891d300-2bf9-425c-a18f-a5d018a06de2.jpg",
    "healthz",
  ];
  const stats = {},
    times = [],
    start = performance.now();
  await Promise.all(
    Array.from({ length: 25 }, async (_, i) => {
      for (let round = 0; round < 25; round++) {
        const due = start + round * 1250 + i * 50;
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, due - performance.now())),
        );
        await Promise.all(
          paths.map(async (path) => {
            const t = performance.now();
            const r = await fetch(origin + "/api/" + path, {
              redirect: "manual",
              signal: AbortSignal.timeout(5000),
            });
            const body = await r.text();
            if (body.includes("private-id") || body.includes("hidden-id"))
              throw Error("private data exposed");
            const code = r.status;
            if (code === 200) {
              const data = JSON.parse(body);
              if (
                (path === "settings" && data.revision !== 7) ||
                (path === "featured" && data.featured?.length !== 1) ||
                (path === "featured/story" &&
                  (data.item?.id !== "story" ||
                    data.item.imageUrls.length !== 1)) ||
                (path === "count" && data.count !== 1) ||
                (path === "home-picks" && !Array.isArray(data.photos))
              )
                throw Error("bad payload " + path);
            }
            const key = path.split("/")[0] + " " + code;
            stats[key] = (stats[key] || 0) + 1;
            times.push(performance.now() - t);
          }),
        );
      }
    }),
  );
  times.sort((a, b) => a - b);
  console.log(
    "LOAD",
    JSON.stringify({
      stats,
      n: times.length,
      seconds: (performance.now() - start) / 1000,
      p95: times[Math.floor(times.length * 0.95)],
    }),
  );
  if (
    stats["site-images 302"] !== 625 ||
    Object.entries(stats).some(
      ([k]) => !k.endsWith(" 200") && k !== "site-images 302",
    )
  )
    throw Error("Unexpected public responses");
  const deleted = await fetch(origin + "/api/admin/featured/story", {
    method: "DELETE",
    headers: { Authorization: admin },
  });
  if (
    !deleted.ok ||
    (await fetch(origin + "/api/featured/story")).status !== 404 ||
    (await (await fetch(origin + "/api/featured")).json()).featured.length
  )
    throw Error("stale published story");
  console.log("PASS removed story disappears from both caches");
};
