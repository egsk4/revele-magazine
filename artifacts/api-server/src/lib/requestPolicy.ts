const origins = new Set([
  "https://www.revelemagazine.com",
  "https://revelemagazine.com",
]);
export function allowedOrigin(origin: string | undefined, dev = false) {
  return (
    !origin ||
    origins.has(origin) ||
    (dev &&
      /^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(origin))
  );
}

// Keep editorial copy as text. Escape at output, preserving punctuation, tabs,
// line breaks and Unicode in names and stories. Don't rewrite credentials.
export function validJson(value: unknown, depth = 0): boolean {
  if (depth > 18) return false;
  if (typeof value === "string")
    return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
  if (value === null || typeof value !== "object") return true;
  if (Array.isArray(value))
    return value.every((item) => validJson(item, depth + 1));
  return Object.entries(value).every(
    ([key, item]) =>
      !["__proto__", "constructor", "prototype"].includes(key) &&
      validJson(key, depth + 1) &&
      validJson(item, depth + 1),
  );
}
