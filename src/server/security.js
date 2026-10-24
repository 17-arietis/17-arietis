import {
  randomBytes,
  createHash,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);

export function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

// Generate a cryptographically random 32-byte secret encoded as hex.
export function generateRandomSecret() {
  return randomBytes(32).toString("hex");
}

export async function hashPassword(password) {
  const salt = generateRandomSecret();
  return `${salt}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  const [salt, derivedKeyHex] = storedHash.split(":");
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(derivedKeyHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
