import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  sha256Hex,
  generateRandomSecret,
} from "../src/server/security.js";
import { gateToken, validGate } from "../src/server/auth/gate.js";

test("passwords are independently salted and verified", async () => {
  const first = await hashPassword("a long password");
  const second = await hashPassword("a long password");
  assert.notEqual(first, second);
  assert.equal(await verifyPassword("a long password", first), true);
  assert.equal(await verifyPassword("wrong password", first), false);
  assert.ok(!first.includes("a long password"));
});
test("gate rejects absent, forged and modified tokens", () => {
  const valid = gateToken();
  assert.equal(validGate(valid), true);
  assert.equal(validGate(), false);
  assert.equal(validGate("anything"), false);
  assert.equal(validGate(valid + "x"), false);
  const [expires, sig] = valid.split(".");
  assert.equal(validGate(`${Number(expires) + 1000}.${sig}`), false);
});
test("random secrets are hexadecimal and SHA-256 digests retain their expected format", () => {
  const a = generateRandomSecret(),
    b = generateRandomSecret();
  assert.equal(a.length, 64);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, b);
  assert.notEqual(sha256Hex(a), a);
  assert.equal(
    sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
