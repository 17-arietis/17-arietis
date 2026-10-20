import "dotenv/config";
import { defineConfig } from "prisma/config";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { databaseConfig } from "./server/database-config.js";

// Match the reference project's adapter-based CLI setup, so migrations use
// the same configured local file or remote libSQL service as the application.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  engine: "js",
  experimental: { adapter: true },
  adapter: async () => {
    const { filename, ...config } = databaseConfig();
    if (filename) mkdirSync(path.dirname(filename), { recursive: true });
    return new PrismaLibSQL(config);
  },
});
