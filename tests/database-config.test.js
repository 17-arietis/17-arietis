import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { databaseConfig, projectRoot } from "../server/database-config.js";

test("local database paths and file URLs resolve to the same project-root file", () => {
  const filename = path.join(
    projectRoot,
    ".local",
    "database with spaces.sqlite",
  );
  const expected = { filename, url: pathToFileURL(filename).href };
  assert.deepEqual(
    databaseConfig({
      DATABASE_URL: "file:./.local/database with spaces.sqlite",
    }),
    expected,
  );
  assert.deepEqual(databaseConfig({ DATABASE_URL: expected.url }), expected);
});

test("remote libSQL and self-hosted HTTP configuration use the environment token", () => {
  const remote = databaseConfig({
    DATABASE_URL: "libsql://test-db.turso.io",
    TURSO_AUTH_TOKEN: " test-token ",
  });
  assert.equal(new URL(remote.url).protocol, "libsql:");
  assert.equal(remote.authToken, "test-token");
  assert.equal(remote.filename, undefined);
  assert.equal(
    databaseConfig({ DATABASE_URL: "http://127.0.0.1:8080" }).authToken,
    undefined,
  );
  assert.throws(
    () => databaseConfig({ DATABASE_URL: "postgres://localhost/database" }),
    /仅支持/,
  );
  assert.throws(() => databaseConfig({}), /DATABASE_URL/);
  assert.throws(
    () => databaseConfig({ DATABASE_URL: "file:./local.sqlite", VERCEL: "1" }),
    /Vercel/,
  );
});
