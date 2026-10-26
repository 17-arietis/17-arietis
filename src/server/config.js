import {
  linkSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { generateRandomSecret } from "./security.js";

export const production =
  process.env.NODE_ENV === "production" || !!process.env.VERCEL;

// Persist across process restarts as well as Next.js hot reloads and workers.
// This file is ignored by Git and is never used in production.
const secretKey = Symbol.for("17-arietis.persisted-development-secret");
function localSecret() {
  if (globalThis[secretKey]) return globalThis[secretKey];
  const directory = path.join(process.cwd(), ".local");
  const file = path.join(directory, "development-secret");
  let value;
  try {
    value = readFileSync(file, "utf8").trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    mkdirSync(directory, { recursive: true });
    const temporary = `${file}.${process.pid}.${generateRandomSecret()}.tmp`;
    writeFileSync(temporary, generateRandomSecret(), { flag: "wx", mode: 0o600 });
    try {
      // Publish only a fully written key; concurrent workers reuse the winner.
      linkSync(temporary, file);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    } finally {
      unlinkSync(temporary);
    }
    value = readFileSync(file, "utf8").trim();
  }
  if (!/^[0-9a-f]{64}$/.test(value))
    throw new Error(
      "Invalid .local/development-secret; restore it or configure AUTH_SECRET and SESSION_SECRET",
    );
  return (globalThis[secretKey] = value);
}
export function authSecret() {
  const value = process.env.AUTH_SECRET;
  if (value && value.length >= 32) return value;
  if (production || value)
    throw new Error("AUTH_SECRET must contain at least 32 characters");
  return localSecret();
}
export function gateSecret() {
  if (
    production &&
    (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
  )
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  return process.env.SESSION_SECRET || localSecret();
}

export function clientAddress(request) {
  // Vercel overwrites this header; ignore untrusted forwarding headers locally.
  return production
    ? request.headers.get("x-vercel-forwarded-for") || "unknown"
    : "local";
}
