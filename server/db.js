import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { databaseConfig } from "./database-config.js";

const production =
  process.env.NODE_ENV === "production" || !!process.env.VERCEL;
// One client per server process; also survives Next.js development reloads.
const stateKey = Symbol.for("17-arietis.prisma");
const state = (globalThis[stateKey] ||= { client: null });

export function getPrisma() {
  if (!state.client) {
    const { filename, ...config } = databaseConfig();
    if (filename) fs.mkdirSync(path.dirname(filename), { recursive: true });
    state.client = new PrismaClient({ adapter: new PrismaLibSQL(config) });
  }
  return state.client;
}

export async function closeDatabase() {
  await state.client?.$disconnect();
  state.client = null;
}

export { production };
