import {
  randomBytes,
  createHash,
  createHmac,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("hex");
export async function passwordHash(password) {
  const salt = token();
  return `${salt}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}
export async function passwordMatches(password, saved) {
  const [salt, key] = saved.split(":");
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
// Keep the development signing key across Next.js hot reloads and route bundles.
const secretKey = Symbol.for("17-arietis.development-secret");
const localSecret = (globalThis[secretKey] ||= token());
export function authSecret() {
  const value = process.env.AUTH_SECRET;
  if (value && value.length >= 32) return value;
  if (process.env.NODE_ENV === "production" || process.env.VERCEL)
    throw new Error("AUTH_SECRET must contain at least 32 characters");
  return localSecret;
}
function secret() {
  if (
    (process.env.NODE_ENV === "production" || process.env.VERCEL) &&
    (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
  )
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  return process.env.SESSION_SECRET || localSecret;
}
export function gateToken() {
  const body = String(Date.now() + 30 * 60 * 1000);
  return `${body}.${createHmac("sha256", secret()).update(body).digest("hex")}`;
}
export function validGate(value = "") {
  const [body, signature = ""] = value.split(".");
  const expected = createHmac("sha256", secret())
    .update(body || "")
    .digest("hex");
  return (
    Number(body) > Date.now() &&
    signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  );
}
