import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { databaseConfig } from "./config.js";
import { sha256Hex } from "../security.js";

// One client per server process; also survives Next.js development reloads.
const stateKey = Symbol.for("17-arietis.prisma");
const state = (globalThis[stateKey] ||= { client: null });

// Inspect the driver's outgoing request without logging credentials, SQL or URL parameters.
async function fetchLibsql(request) {
  const response = await fetch(request);
  if (response.status === 401 && request.method === "POST") {
    const authorization = request.headers.get("authorization");
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
    console.error("[libsql] HTTP 401", {
      host: new URL(request.url).hostname,
      redirected: response.redirected,
      tokenFingerprint: token ? sha256Hex(token).slice(0, 12) : null,
      matchesEnv: Boolean(token && token === process.env.TURSO_AUTH_TOKEN?.trim()),
    });
  }
  return response;
}

export function getPrisma() {
  if (!state.client) {
    const { filename, ...config } = databaseConfig();
    if (filename) fs.mkdirSync(path.dirname(filename), { recursive: true });
    if (!filename && process.env.NODE_ENV === "production") config.fetch = fetchLibsql;
    state.client = new PrismaClient({ adapter: new PrismaLibSQL(config) });
  }
  return state.client;
}

export async function closeDatabase() {
  await state.client?.$disconnect();
  state.client = null;
}
