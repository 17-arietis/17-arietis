import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@libsql/client";
import { encode } from "next-auth/jwt";
import { clearMailEnvironment } from "./mail-env.js";

const directory = await mkdtemp(path.join(tmpdir(), "arietis-jwt-"));
process.env.DATABASE_URL = pathToFileURL(path.join(directory, "test.sqlite")).href;
process.env.NODE_ENV = "test";
process.env.TURSO_AUTH_TOKEN = "";
clearMailEnvironment();
process.env.ADMIN_EMAIL = "";
process.env.APP_ORIGIN = "";
process.env.AUTH_SECRET = "isolated-jwt-tests-with-at-least-32-characters";
delete process.env.VERCEL;
delete process.env.AUTH_URL;
delete process.env.NEXTAUTH_URL;
const bootstrap = createClient({ url: process.env.DATABASE_URL });
const migrations = new URL("../prisma/migrations/", import.meta.url);
for (const name of (await readdir(migrations)).filter((name) => /^\d/.test(name)).sort()) {
  await bootstrap.executeMultiple(await readFile(new URL(name + "/migration.sql", migrations), "utf8"));
}
bootstrap.close();
const { getPrisma, closeDatabase } = await import("../src/server/db/client.js");
const { hashPassword } = await import("../src/server/security.js");
const { client } = await import("./auth-client.js");
const { routeRequest } = await import("./route-request.js");
const db = getPrisma();
const password = "ExistingScryptPassword123";
async function account(id) {
  return db.user.create({ data: {
    id, email: id + "@example.invalid", name: id, role: "user",
    password: await hashPassword(password), createdAt: BigInt(Date.now()),
  } });
}

test("Auth.js ignores client privileges and session updates; authVersion revokes all old JWTs", async () => {
  const user = await account("versioned");
  const visitor = client();
  const login = await visitor.signIn("credentials", {
    email: user.email, password, role: "admin", authVersion: 99,
  });
  assert.equal(login.error, null);
  assert.deepEqual(login.data.user, { id: user.id, email: user.email, name: user.name, role: "user" });
  assert.equal(Object.hasOwn(login.data.user, "authVersion"), false);
  const cookies = visitor.cookies();
  const key = Object.keys(cookies).find((name) => name.endsWith("session-token"));
  assert.ok(key);
  assert.equal(cookies[key].split(".").length, 5); // Encrypted JWE, not a database lookup token.
  assert.match(login.response.headers.getSetCookie().join(";"), /HttpOnly/);
  assert.match(login.response.headers.getSetCookie().join(";"), /SameSite=Lax/i);
  const updated = await visitor.updateSession({ user: { id: "demo-admin", role: "admin" }, authVersion: 99 });
  assert.equal(updated.data.user.id, user.id);
  assert.equal(updated.data.user.role, "user");
  assert.equal((await visitor("/api/users")).status, 403);
  await db.user.update({ where: { id: user.id }, data: { name: "新昵称" } });
  assert.equal((await visitor("/api/auth/session")).data.user.name, "新昵称");
  const admin = client();
  await admin.signIn("demo", { role: "admin" });
  assert.equal((await admin("/api/users/" + user.id, { role: "user" }, "PATCH")).status, 200);
  assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 0);
  assert.equal((await client(cookies)("/api/videos")).status, 200);
  assert.equal((await admin("/api/users/" + user.id, { role: "member" }, "PATCH")).status, 200);
  assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 1);
  assert.equal((await client(cookies)("/api/videos")).status, 401);
  assert.equal((await visitor.updateSession({ authVersion: 1 })).data, null);
  const fresh = await visitor.signIn("credentials", { email: user.email, password });
  assert.equal(fresh.error, null);
  assert.equal(fresh.data.user.role, "member");
  assert.equal((await visitor("/api/projects")).status, 200);
  assert.equal((await admin("/api/users/" + user.id, { role: "member" }, "PATCH")).status, 200);
  assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 1);
  assert.equal((await visitor("/api/projects")).status, 200);
  assert.deepEqual(await db.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type='table' AND name='sessions'"), []);
});

test("CLI password resets revoke JWTs while ordinary signout only clears that browser", async () => {
  const user = await account("password-reset");
  const visitor = client();
  assert.equal((await visitor.signIn("credentials", { email: user.email, password })).error, null);
  const copied = visitor.cookies();
  await visitor.signOut();
  assert.equal((await visitor("/api/auth/session")).data, null);
  assert.equal((await client(copied)("/api/videos")).status, 200);
  assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 0);
  await promisify(execFile)(process.execPath, [
    fileURLToPath(new URL("../scripts/manage-user.mjs", import.meta.url)),
    "password", "--email", user.email, "--password", "NewScryptPassword123",
  ], { env: process.env });
  assert.equal((await client(copied)("/api/videos")).status, 401);
  assert.equal((await visitor.signIn("credentials", { email: user.email, password })).code, "invalid_credentials");
  assert.equal((await visitor.signIn("credentials", { email: user.email, password: "NewScryptPassword123" })).error, null);
});

test("expired, modified, legacy and versionless tokens fail closed; deleted and disabled users are rejected", async () => {
  const user = await account("invalid-token");
  const visitor = client();
  await visitor.signIn("credentials", { email: user.email, password });
  const jar = visitor.cookies();
  const key = Object.keys(jar).find((name) => name.endsWith("session-token"));
  const options = { secret: process.env.AUTH_SECRET, salt: key };
  const expired = await encode({ ...options, token: { sub: user.id, authVersion: 0 }, maxAge: -120 });
  const versionless = await encode({ ...options, token: { sub: user.id }, maxAge: 60 });
  const wrongKey = await encode({ ...options, secret: "another-secret-with-at-least-32-characters", token: { sub: user.id, authVersion: 0 } });
  for (const value of [expired, versionless, wrongKey, jar[key].slice(0, 30) + "tampered"]) {
    assert.equal((await client({ [key]: value })("/api/videos")).status, 401);
    const stale = client({ [key]: value });
    const session = await stale("/api/auth/session");
    assert.equal(session.data, null);
    assert.ok(session.response.headers.getSetCookie().some((cookie) => cookie.startsWith(key + "=") && cookie.includes("Max-Age=0")));
    assert.equal(stale.cookies()[key], "");
    assert.equal((await stale("/api/auth/session")).data, null);
  }
  const split = Math.floor(wrongKey.length / 2);
  const chunked = client({ [key + ".0"]: wrongKey.slice(0, split), [key + ".1"]: wrongKey.slice(split) });
  assert.equal((await chunked("/api/auth/session")).data, null);
  assert.equal(chunked.cookies()[key + ".0"], "");
  assert.equal(chunked.cookies()[key + ".1"], "");
  assert.equal((await chunked.signIn("credentials", { email: user.email, password })).error, null);
  assert.equal((await chunked("/api/videos")).status, 200);
  assert.equal((await client({ arietis_session: "legacy-database-token" })("/api/videos")).status, 401);
  await db.user.update({ where: { id: user.id }, data: { role: "guest" } });
  assert.equal((await client(jar)("/api/videos")).status, 401);
  assert.equal((await visitor.signIn("credentials", { email: user.email, password })).code, "account_disabled");
  await db.user.delete({ where: { id: user.id } });
  assert.equal((await client(jar)("/api/videos")).status, 401);
});

test("native Auth.js sign-in requires CSRF and enforces login rate limits", async () => {
  const user = await account("csrf");
  const response = await routeRequest(new Request("http://127.0.0.1:3000/api/auth/callback/credentials", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
    body: new URLSearchParams({ email: user.email, password }).toString(),
  }));
  assert.equal(new URL((await response.json()).url).searchParams.get("error"), "MissingCSRF");
  assert.ok(!response.headers.getSetCookie().some((value) => value.includes("session-token=")));
  const visitor = client();
  for (let i = 0; i < 10; i++)
    assert.equal((await visitor.signIn("credentials", { email: user.email, password: "wrong" })).code, "invalid_credentials");
  assert.equal((await visitor.signIn("credentials", { email: user.email, password })).code, "rate_limited");
});

test("production excludes the demo provider and rejects demo credentials", async () => {
  const script = `
    import assert from "node:assert/strict";
    import { NextRequest } from "next/server.js";
    const { handlers } = await import("./src/server/auth/auth.js");
    const response = await handlers.GET(new NextRequest("https://station.example/api/auth/providers"));
    const providers = await response.json();
    assert.equal(response.status, 200);
    assert.ok(providers.credentials && providers.verification);
    assert.equal(providers.demo, undefined);
    const { authenticateDemo } = await import("./src/server/auth/demo.js");
    await assert.rejects(authenticateDemo({ role: "admin" }), { status: 404 });
    console.log("production auth verified");
  `;
  const result = await promisify(execFile)(process.execPath, [
    "--import", "./tests/register-next.js", "--input-type=module", "-e", script,
  ], { env: { ...process.env, NODE_ENV: "production", APP_ORIGIN: "https://station.example" } });
  assert.match(result.stdout, /production auth verified/);
});

test.after(async () => {
  await closeDatabase();
  assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
  assert.ok(path.basename(directory).startsWith("arietis-jwt-"));
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
