import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { TOTP, Secret } from "otpauth";
import { derive } from "./memberAuth";

// The authenticator seed has to be recoverable to verify codes. Use an
// independent password-derived key and never persist the plaintext seed.
async function key(password: string, salt: string) {
  return (await derive(password, "editor-totp-v1:" + salt)).subarray(0, 32);
}
export const newSeed = () => new Secret({ size: 20 }).base32;
export async function wrapSeed(seed: string, password: string) {
  const salt = randomBytes(16).toString("hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await key(password, salt), iv);
  const value = Buffer.concat([cipher.update(seed, "ascii"), cipher.final()]);
  return [
    salt,
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    value.toString("hex"),
  ].join(".");
}

export async function readSeed(stored: string, password: string) {
  const [salt, iv, tag, value] = stored.split(".");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    await key(password, salt),
    Buffer.from(iv, "hex"),
  );
  cipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([
    cipher.update(Buffer.from(value, "hex")),
    cipher.final(),
  ]).toString("ascii");
}
export function validStep(seed: string, code: unknown) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return null;
  const timestamp = Date.now();
  const delta = new TOTP({
    secret: seed,
    digits: 6,
    period: 30,
    algorithm: "SHA1",
  }).validate({ token: code.trim(), timestamp, window: 1 });
  return delta === null ? null : Math.floor(timestamp / 30000) + delta;
}
