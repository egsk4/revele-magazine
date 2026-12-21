import { Readable } from "node:stream";
import { ZipFile } from "yazl";

type Entry = {
  id: string;
  name: string | null;
  series: string | null;
  files: string[] | null;
  credits: string | null;
  instagram: string | null;
  issue: string | null;
};

function slug(value: string | null, fallback: string) {
  const safe = (value || "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-");
  return (
    Array.from(safe).slice(0, 30).join("").replace(/^-|-$/g, "") || fallback
  );
}

export function exportNames(sub: Entry) {
  const base = [
    slug(sub.name, "Artist"),
    slug(sub.series, "Untitled"),
    slug(sub.id, "Entry").slice(0, 8),
  ].join("_");
  const frames = (sub.files || []).map((key, i) => {
    const ext = key.match(/\.(jpe?g|png|tiff?)$/i)?.[1]?.toLowerCase() || "bin";
    return base + "_" + String(i + 1).padStart(2, "0") + "." + ext;
  });
  return { archive: base + ".zip", frames };
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function seriesZip(
  sub: Entry,
  read: (key: string) => AsyncIterable<Uint8Array>,
) {
  const zip = new ZipFile();
  const output = zip.outputStream as Readable;
  zip.on("error", (err) => output.destroy(err));
  const { frames } = exportNames(sub);
  const title =
    (sub.name || "Unknown artist") + " — " + (sub.series || "Untitled");
  const info = [
    sub.instagram,
    sub.issue && "Issue " + sub.issue,
    "Submission " + sub.id,
    sub.credits,
  ]
    .filter(Boolean)
    .join("\n");
  const cards = frames.map((name) => {
    const src = encodeURIComponent(name);
    const preview = /\.tiff?$/i.test(name)
      ? "Open TIFF original"
      : '<img loading="lazy" alt="Open original" src="' + src + '">';
    return (
      '<a href="' + src + '">' + preview + "<br>" + escapeHtml(name) + "</a>"
    );
  });
  const sheet = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title><style>
body{background:#161513;color:#f7eddb;margin:5%;font:16px/1.5 system-ui;overflow-wrap:anywhere}
h1{font:italic 2.5rem Georgia}p{white-space:pre-wrap}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:2rem}
a{color:#eacf97;font-size:.85rem}img{width:100%;height:320px;object-fit:contain;background:#100f0e}
</style><header>RÉVÈLE · ${frames.length} FRAMES</header><h1>${escapeHtml(title)}</h1><p>${escapeHtml(info)}</p><main>${cards.join("")}</main></html>`;
  zip.addBuffer(Buffer.from(sheet), "index.html");
  zip.addBuffer(
    Buffer.from([title, info, "", ...frames].join("\r\n")),
    "Credits.txt",
  );
  // Open each object only when yazl starts its entry. Originals can be 300 MB each.
  (sub.files || []).forEach((key, i) => {
    const source = Readable.from(
      (async function* () {
        yield* read(key);
      })(),
      { objectMode: false },
    );
    source.on("error", (err) => zip.emit("error", err));
    zip.addReadStream(source, frames[i], { compress: false });
  });
  zip.end();
  return output;
}
