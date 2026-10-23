import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";

test("JWT migration preserves existing users and removes database sessions", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "arietis-auth-migration-"));
  const db = createClient({ url: pathToFileURL(path.join(directory, "db.sqlite")).href });
  try {
    const root = new URL("../prisma/migrations/", import.meta.url);
    const migration = "20261024000000_auth_jwt";
    const sql = (name) => readFile(new URL(name + "/migration.sql", root), "utf8");
    for (const name of (await readdir(root)).filter((name) => /^\d/.test(name) && name < migration).sort())
      await db.executeMultiple(await sql(name));
    await db.execute("INSERT INTO users(id,email,name,password,role,created_at) VALUES ('existing','old@example.invalid','原昵称','salt:hash','member',12345)");
    await db.execute("INSERT INTO sessions(token,user_id,expires) VALUES ('old-session','existing',9999999999999)");
    await db.executeMultiple(await sql(migration));
    const user = (await db.execute("SELECT * FROM users WHERE id='existing'")).rows[0];
    assert.equal(user.email, "old@example.invalid");
    assert.equal(user.name, "原昵称");
    assert.equal(user.password, "salt:hash");
    assert.equal(user.role, "member");
    assert.equal(user.created_at, 12345);
    assert.equal(user.auth_version, 0);
    assert.equal((await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='sessions'")).rows.length, 0);
    assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
  } finally {
    db.close();
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith("arietis-auth-migration-"));
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
