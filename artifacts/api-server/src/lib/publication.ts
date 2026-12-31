export const PUBLIC_PAGES = [
  "home",
  "issue",
  "mood",
  "featured",
  "guidelines",
  "submit",
  "status",
  "about",
  "opencall",
  "faq",
  "contact",
  "press",
  "terms",
  "privacy",
];

export function accepting(
  row?: { deadline: Date | null; hiddenPages: string[] },
  now = Date.now(),
) {
  return (
    !!row &&
    !row.hiddenPages.includes("submit") &&
    (!row.deadline || row.deadline.getTime() > now)
  );
}

export function pageList(input: unknown) {
  if (!Array.isArray(input) || input.some((key) => !PUBLIC_PAGES.includes(key)))
    return null;
  return PUBLIC_PAGES.filter((key) => input.includes(key));
}

export const assetName =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|webp|png)$/;
export function assetExtension(body: Buffer) {
  if (body.length < 16) return null;
  if (body.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "jpg";
  if (
    body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "png";
  if (
    body.toString("ascii", 0, 4) === "RIFF" &&
    body.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
  return null;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function short(value: unknown, length: number): value is string {
  return (
    typeof value === "string" && value.length <= length && !value.includes("\0")
  );
}
function fields(input: unknown, valid: (v: unknown, k: string) => boolean) {
  return (
    record(input) &&
    Object.entries(input).every(
      ([key, value]) =>
        /^[a-z][a-zA-Z0-9_-]{0,75}$/.test(key) &&
        !Object.hasOwn(Object.prototype, key) &&
        valid(value, key),
    )
  );
}
const percentage = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;
function picture(input: unknown) {
  return (
    record(input) &&
    Object.keys(input).every((k) => ["file", "alt", "x", "y"].includes(k)) &&
    (input.file === undefined ||
      (short(input.file, 64) && assetName.test(input.file))) &&
    (input.alt === undefined || short(input.alt, 300)) &&
    (input.x === undefined || percentage(input.x)) &&
    (input.y === undefined || percentage(input.y))
  );
}

export function validSite(value: unknown): value is Record<string, unknown> {
  if (!record(value) || JSON.stringify(value).length > 90000) return false;
  return Object.entries(value).every(([key, v]) => {
    switch (key) {
      case "copy":
        return fields(v, (t) => short(t, 5000));
      case "links":
        return fields(
          v,
          (url) =>
            short(url, 500) &&
            /^(https:\/\/[^\s/]+\S*|mailto:[^\s@?]+@[^\s@?]+)$/i.test(url),
        );
      case "media":
        return fields(v, picture);
      case "blocks":
        return fields(v, (x) => typeof x === "boolean");
      case "titles":
        return fields(v, (t) => short(t, 100));
      case "descriptions":
        return fields(v, (t) => short(t, 250));
      case "accent":
        return short(v, 7) && /^#[a-f\d]{6}$/i.test(v);
      case "theme":
        return v === "dark" || v === "light";
      case "analytics":
        return typeof v === "boolean";
      case "issue":
        return short(v, 35) && !!v.trim();
      case "title":
        return short(v, 90) && !!v.trim();
      case "notice":
        return short(v, 150);
      case "noticePage":
        return (
          v === "" ||
          (PUBLIC_PAGES.includes(String(v)) && typeof v === "string")
        );
      default:
        return false;
    }
  });
}

export function metric(body: unknown) {
  if (!record(body) || body.consent !== true) return null;
  const { page, event, device } = body;
  if (
    !short(page, 24) ||
    ![...PUBLIC_PAGES, "article"].includes(page) ||
    !short(event, 24) ||
    ![
      "view",
      "visit",
      "photo",
      "form_start",
      "print_click",
      "print_preview",
      "submitted",
      "contact",
      "status_check",
    ].includes(event) ||
    !short(device, 12) ||
    !["phone", "tablet", "desktop"].includes(device)
  )
    return null;
  return { page, event, device };
}

