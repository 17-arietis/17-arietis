import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const config = new URL("../src/server/config.js", import.meta.url).href;
const jwt = new URL("../node_modules/next-auth/jwt.js", import.meta.url).href;
const gate = new URL("../src/server/auth/gate.js", import.meta.url).href;
const configuredKey = "explicit-auth-key-with-at-least-32-characters";
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), "arietis-secret-"));
  t.after(async () => {
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith("arietis-secret-"));
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return directory;
}
function run(directory, source, env = {}) {
  return exec(process.execPath, ["--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import { authSecret, gateSecret } from ${JSON.stringify(config)};
    ${source}
  `], {
    cwd: directory,
    windowsHide: true,
    env: { ...process.env, NODE_ENV: "development", VERCEL: "", AUTH_SECRET: "", REGISTER_SESSION_SECRET: "", ...env },
  });
}

test("development JWT and gate cookies survive a process restart without configured secrets", async (t) => {
  const directory = await fixture(t);
  const first = await run(directory, `
    import { encode } from ${JSON.stringify(jwt)};
    import { gateToken } from ${JSON.stringify(gate)};
    console.log(JSON.stringify({
      token: await encode({ secret: authSecret(), salt: 'authjs.session-token', token: { sub: 'restart-user' } }),
      gate: gateToken(),
    }));
  `);
  await run(directory, `
    import { decode } from ${JSON.stringify(jwt)};
    import { validGate } from ${JSON.stringify(gate)};
    const previous = JSON.parse(process.env.TEST_SESSION);
    assert.equal((await decode({ secret: authSecret(), salt: 'authjs.session-token', token: previous.token })).sub, 'restart-user');
    assert.equal(validGate(previous.gate), true);
  `, { TEST_SESSION: first.stdout });
  assert.match(await readFile(path.join(directory, ".local/development-secret"), "utf8"), /^[0-9a-f]{64}$/);
});

test("concurrent development workers publish and reuse one complete key", async (t) => {
  const directory = await fixture(t);
  const results = await Promise.all(Array.from({ length: 6 }, () => run(directory, `
    import { createHash } from 'node:crypto';
    console.log(createHash('sha256').update(authSecret()).digest('hex'));
  `)));
  assert.equal(new Set(results.map((result) => result.stdout.trim())).size, 1);
  assert.deepEqual(await readdir(path.join(directory, ".local")), ["development-secret"]);
});

test("configured keys override the local key and do not create a fallback file", async (t) => {
  const directory = await fixture(t);
  for (const NODE_ENV of ["development", "production"]) {
    await run(directory, `
      assert.equal(authSecret(), process.env.AUTH_SECRET);
      assert.equal(gateSecret(), process.env.REGISTER_SESSION_SECRET);
    `, { NODE_ENV, AUTH_SECRET: configuredKey, REGISTER_SESSION_SECRET: configuredKey + "-gate" });
  }
  assert.deepEqual(await readdir(directory), []);
});

test("production and Vercel never fall back to a development key", async (t) => {
  const directory = await fixture(t);
  await run(directory, "authSecret();");
  for (const env of [{ NODE_ENV: "production" }, { VERCEL: "1" }]) {
    await run(directory, `
      assert.throws(authSecret, /AUTH_SECRET must contain at least 32 characters/);
      assert.throws(gateSecret, { message: 'REGISTER_SESSION_SECRET must contain at least 32 characters' });
    `, { ...env, SESSION_SECRET: configuredKey });
  }
});

test("short configured and corrupt stored keys are rejected without rotating secrets", async (t) => {
  const directory = await fixture(t);
  await run(directory, "assert.throws(authSecret, /AUTH_SECRET must contain at least 32 characters/);", { AUTH_SECRET: "too-short" });
  assert.deepEqual(await readdir(directory), []);
  await mkdir(path.join(directory, ".local"));
  const file = path.join(directory, ".local/development-secret");
  await writeFile(file, "incomplete-key");
  await run(directory, "assert.throws(authSecret, /Invalid .local/);");
  assert.equal(await readFile(file, "utf8"), "incomplete-key");
});
