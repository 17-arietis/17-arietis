import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { passwordMatches } from "../server/security.js";

const execute = promisify(execFile);
const script = fileURLToPath(new URL("../scripts/manage-user.mjs", import.meta.url));

test("local user CLI creates accounts, preserves omitted fields and revokes credentials atomically", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "arietis-user-cli-"));
  const url = pathToFileURL(path.join(directory, "test.sqlite")).href;
  const db = createClient({ url });
  const env = {
    ...process.env,
    DATABASE_URL: url,
    TURSO_AUTH_TOKEN: "",
    VERCEL: "",
    NODE_ENV: "test",
  };
  async function run(...args) {
    try {
      const result = await execute(process.execPath, [script, ...args], { env });
      return { ...result, code: 0 };
    } catch (error) {
      return { code: error.code, stdout: error.stdout, stderr: error.stderr };
    }
  }
  const account = async (email = "owner@example.com") =>
    (await db.execute({ sql: "SELECT * FROM users WHERE email = ?", args: [email] })).rows[0];
  const sessionCount = async () => (await db.execute("SELECT COUNT(*) AS n FROM sessions")).rows[0].n;
  async function addSession(id) {
    await db.execute({
      sql: "INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)",
      args: ["test-session", id, Date.now() + 60000],
    });
  }
  try {
    const migrations = new URL("../prisma/migrations/", import.meta.url);
    for (const entry of (await readdir(migrations, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name))) {
      await db.executeMultiple(await readFile(new URL(`${entry.name}/migration.sql`, migrations), "utf8"));
    }
    assert.equal((await run("--help")).code, 0);
    assert.match((await run()).stdout, /创建用户/);
    const password = "OriginalPassword123";
    const created = await run("create", "--email", " OWNER@Example.com ", "--name", "初始昵称", "--password", password);
    assert.equal(created.code, 0, created.stderr);
    assert.ok(!created.stdout.includes(password));
    const original = await account();
    assert.equal(original.role, "user");
    assert.equal(original.name, "初始昵称");
    assert.ok(await passwordMatches(password, original.password));
    assert.ok(!created.stdout.includes(original.password));
    await addSession(original.id);

    const renamed = await run("edit", "--email", original.email, "--name", "更新昵称");
    assert.equal(renamed.code, 0, renamed.stderr);
    assert.equal((await account()).name, "更新昵称");
    assert.equal((await account()).password, original.password);
    assert.equal(await sessionCount(), 1);

    // A duplicate email must not update credentials or revoke sessions.
    assert.equal((await run("create", "--email", "other@example.com", "--name", "其他用户", "--role", "admin", "--password", password)).code, 0);
    assert.equal((await account("other@example.com")).role, "admin");
    const beforeConflict = await account();
    const conflict = await run("edit", "--email", original.email, "--new-email", "other@example.com", "--password", "ChangedPassword123");
    assert.equal(conflict.code, 1);
    assert.match(conflict.stderr, /邮箱已被使用/);
    assert.ok(!conflict.stderr.includes("ChangedPassword123"));
    assert.deepEqual(await account(), beforeConflict);
    assert.equal(await sessionCount(), 1);
    assert.equal((await run("create", "--email", original.email, "--name", "覆盖", "--password", password)).code, 1);
    assert.deepEqual(await account(), beforeConflict);

    for (const args of [
      ["edit", "--email", "missing@example.com", "--name", "不存在"],
      ["edit", "--email", original.email],
      ["edit", "--email", original.email, "--role", "invalid"],
      ["edit", "--email", original.email, "--name", " "],
      ["edit", "--email", original.email, "--name", "名".repeat(41)],
      ["edit", "--email", original.email, "--new-email", "bad-email"],
      ["password", "--email", original.email, "--password", "short"],
      ["password", "--email", original.email, "--password", "x".repeat(129)],
      ["password", "--email", original.email, "--role", "admin", "--password", password],
      ["password", original.email, "other@example.com", "--password", password],
      ["password", original.email, "--email", "other@example.com", "--password", password],
      ["password", "invalid-email", "--password", password],
      ["password", "--email", original.email], // No TTY: must not hang or consume piped secrets.
      ["create", "--email", "bad-email", "--name", "无效", "--password", password],
      ["create", "--email", "missing-name@example.com", "--password", password],
    ]) {
      assert.equal((await run(...args)).code, 1, JSON.stringify(args));
    }
    assert.deepEqual(await account(), beforeConflict);
    assert.equal(await sessionCount(), 1);

    await db.execute({
      sql: "INSERT INTO challenges(id,email,code,payload,expires) VALUES(?,?,?,?,?)",
      args: ["pending", original.email, "unused", "{}", Date.now() + 60000],
    });
    const changed = await run("edit", "--email", original.email, "--new-email", "New@Example.com", "--role", "member");
    assert.equal(changed.code, 0, changed.stderr);
    const updated = await account("new@example.com");
    assert.equal(updated.id, original.id);
    assert.equal(updated.created_at, original.created_at);
    assert.equal(updated.name, "更新昵称");
    assert.equal(updated.role, "member");
    assert.equal(updated.password, original.password);
    assert.equal(await sessionCount(), 0);
    assert.equal((await db.execute("SELECT COUNT(*) AS n FROM challenges")).rows[0].n, 0);

    await addSession(updated.id);
    const reset = await run("password", "--email", updated.email, "--password", " NewPassword123 ");
    assert.equal(reset.code, 0, reset.stderr);
    const final = await account(updated.email);
    assert.ok(await passwordMatches("NewPassword123", final.password));
    assert.equal(await passwordMatches(password, final.password), false);
    assert.equal(final.role, "member");
    assert.equal(final.name, updated.name);
    assert.equal(await sessionCount(), 0);
    assert.ok(!reset.stdout.includes("NewPassword123"));

    // npm.ps1 can strip --email, leaving `password email` as the actual argv.
    await addSession(updated.id);
    const positionalReset = await run("password", updated.email, "--password", "PositionalPassword123");
    assert.equal(positionalReset.code, 0, positionalReset.stderr);
    assert.ok(await passwordMatches("PositionalPassword123", (await account(updated.email)).password));
    assert.equal(await sessionCount(), 0);
    assert.ok(!positionalReset.stdout.includes("PositionalPassword123"));
    assert.ok(!positionalReset.stdout.includes("[ 'password'"));
  } finally {
    db.close();
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith("arietis-user-cli-"));
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
