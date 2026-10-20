import "dotenv/config";
import { createClient } from "@libsql/client";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { databaseConfig } from "../server/database-config.js";

async function main() {
  const { filename, ...config } = databaseConfig();
  if (filename) await mkdir(path.dirname(filename), { recursive: true });
  const client = createClient(config);
  try {
    // Prisma 6's adapter-based schema engine does not bootstrap this table
    // in every workflow. Keep the standard Prisma migration history format.
    await client.execute(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "checksum" TEXT NOT NULL,
      "finished_at" DATETIME,
      "migration_name" TEXT NOT NULL,
      "logs" TEXT,
      "rolled_back_at" DATETIME,
      "started_at" DATETIME NOT NULL DEFAULT current_timestamp,
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    )`);
  } finally {
    client.close();
  }
  const cli = fileURLToPath(
    new URL("../node_modules/prisma/build/index.js", import.meta.url),
  );
  const status = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, "migrate", "deploy"], {
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
  process.exitCode = status;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
