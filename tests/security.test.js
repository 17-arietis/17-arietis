import test from "node:test";
import assert from "node:assert/strict";
import {
  passwordHash,
  passwordMatches,
  gateToken,
  validGate,
  hash,
  token,
} from "../server/security.js";
test("passwords are independently salted and verified", async () => {
  const first = await passwordHash("a long password");
  const second = await passwordHash("a long password");
  assert.notEqual(first, second);
  assert.equal(await passwordMatches("a long password", first), true);
  assert.equal(await passwordMatches("wrong password", first), false);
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
test("security tokens use distinct high-entropy values and digests", () => {
  const a = token(),
    b = token();
  assert.equal(a.length, 64);
  assert.notEqual(a, b);
  assert.notEqual(hash(a), a);
});
