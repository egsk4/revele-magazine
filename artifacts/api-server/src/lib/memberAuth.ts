import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const usernameOf = (input: unknown) => {
  if (typeof input !== "string") return "";
  const value = input.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_.-]{2,31}$/.test(value) ? value : "";
};
export const contactOf = (input: unknown) => {
  if (typeof input !== "string") return "";
  const value = input.trim().toLowerCase();
  return value.length <= 200 &&
    /^[a-z0-9_+.'%-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(value)
    ? value
    : "";
};
export const validPassword = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length >= 12 && v.length <= 128;
export const token = () => randomBytes(32).toString("base64url");
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const issueCode = () =>
  randomBytes(16).toString("hex").match(/.{4}/g)!.join("-");
export function normalizeCode(value: unknown) {
  const clean =
    typeof value === "string" ? value.toLowerCase().replace(/[\s-]/g, "") : "";
  return /^[0-9a-f]{32}$/.test(clean) ? clean : "";
}
export function matchesCode(input: unknown, hash: string) {
  const code = normalizeCode(input);
  return (
    !!code &&
    timingSafeEqual(Buffer.from(digest(code), "hex"), Buffer.from(hash, "hex"))
  );
}

// OWASP scrypt profile with a bounded working set for the shared API server.
let active = 0;
export class AuthBusy extends Error {}
export async function derive(password: string, salt: string) {
  if (active >= 3) throw new AuthBusy();
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        password,
        salt,
        64,
        { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 },
        (error, key) => (error ? reject(error) : resolve(key)),
      ),
    );
  } finally {
    active--;
  }
}
export async function encodePassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return ["s1", salt, (await derive(password, salt)).toString("hex")].join(".");
}
export async function checkPassword(password: string, stored?: string) {
  const [version, salt, expected] = stored?.split(".") ?? [];
  const value = await derive(password, salt || "0".repeat(32));
  return (
    version === "s1" &&
    expected?.length === 128 &&
    /^[a-f0-9]{128}$/.test(expected) &&
    timingSafeEqual(value, Buffer.from(expected, "hex"))
  );
}
