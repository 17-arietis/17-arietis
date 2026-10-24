import { getPrisma } from "../db/client.js";
import { sha256Hex } from "../security.js";
import { fail } from "../../lib/errors.js";

export async function limit(key, max = 10, window = 900000) {
  const now = Date.now(),
    id = sha256Hex(key);
  const row = await getPrisma().$transaction(async (db) => {
    await db.rateLimit.updateMany({
      where: { id, expires: { lt: BigInt(now) } },
      data: { hits: 0, expires: BigInt(now + window) },
    });
    return db.rateLimit.upsert({
      where: { id },
      create: { id, hits: 1, expires: BigInt(now + window) },
      update: { hits: { increment: 1 } },
      select: { hits: true },
    });
  });
  if (row.hits > max) throw fail(429, "尝试次数过多，请稍后再试");
}
