import { generateRandomSecret } from "./security.js";

export const production =
  process.env.NODE_ENV === "production" || !!process.env.VERCEL;

// Keep the development signing key across Next.js hot reloads and route bundles.
const secretKey = Symbol.for("17-arietis.development-secret");
const localSecret = (globalThis[secretKey] ||= generateRandomSecret());
export function authSecret() {
  const value = process.env.AUTH_SECRET;
  if (value && value.length >= 32) return value;
  if (production)
    throw new Error("AUTH_SECRET must contain at least 32 characters");
  return localSecret;
}
export function gateSecret() {
  if (
    production &&
    (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
  )
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  return process.env.SESSION_SECRET || localSecret;
}

export function clientAddress(request) {
  // Vercel overwrites this header; ignore untrusted forwarding headers locally.
  return production
    ? request.headers.get("x-vercel-forwarded-for") || "unknown"
    : "local";
}
