import test from "node:test";
import assert from "node:assert/strict";
import {
  usernameOf,
  contactOf,
  validPassword,
  encodePassword,
  checkPassword,
  issueCode,
  digest,
  normalizeCode,
  matchesCode,
  token,
} from "../src/lib/memberAuth.ts";

test("account and claim identifiers are normalized, short passwords rejected", () => {
  assert.equal(usernameOf("  Dark_Room-01.2 "), "dark_room-01.2");
  for (const bad of [
    "ab",
    "_abc",
    "test user",
    "a".repeat(33),
    ["person"],
    null,
  ])
    assert.equal(usernameOf(bad), "");
  assert.equal(contactOf(" A.B+print@Example.org "), "a.b+print@example.org");
  for (const bad of [
    "test@example.org?bcc=next",
    "artist@example.org\nBcc: person@example.org",
    "a@b",
    "a,b@d.com",
    null,
  ])
    assert.equal(contactOf(bad), "");
  for (const bad of ["short", "           x", "x".repeat(129), [], null])
    assert.equal(validPassword(bad), false);
  assert.equal(validPassword("Four quiet rooms"), true);
});

test("password hashes have separate salts and require the complete password", async () => {
  const password = "Something memorable";
  const one = await encodePassword(password),
    two = await encodePassword(password);
  assert.notEqual(one, two);
  assert.equal(await checkPassword(password, one), true);
  assert.equal(await checkPassword(password + "!", one), false);
  assert.equal(await checkPassword(password), false);
});

test("recovery keys are normalized for copy and paste and verified against their digest", () => {
  const code = issueCode(),
    hash = digest(normalizeCode(code));
  assert.match(code, /^[a-f0-9]{4}(-[a-f0-9]{4}){7}$/);
  assert.ok(
    matchesCode(" " + code.toUpperCase().replaceAll("-", " ") + " ", hash),
  );
  for (const input of [code.slice(0, -1), code + "A", issueCode(), null])
    assert.equal(matchesCode(input, hash), false);
  assert.match(token(), /^[a-zA-Z0-9_-]{43}$/);
});
