import { createHmac, timingSafeEqual } from "node:crypto";
import { gateSecret } from "../config.js";
import { fail } from "../../lib/errors.js";
import { limit } from "./rate-limit.js";

export const gateCookieName = "arietis_gate";
export const gateMaxAge = 1800;

export async function unlockGate(input, address) {
  await limit("gate:" + address, 30);
  if (input.starId !== "17-ari") throw fail(400, "还未找到正确的坐标");
  return gateToken();
}

export function gateToken() {
  const body = String(Date.now() + gateMaxAge * 1000);
  return `${body}.${createHmac("sha256", gateSecret()).update(body).digest("hex")}`;
}
export function validGate(value = "") {
  const [body, signature = ""] = value.split(".");
  const expected = createHmac("sha256", gateSecret())
    .update(body || "")
    .digest("hex");
  return (
    Number(body) > Date.now() &&
    signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  );
}
