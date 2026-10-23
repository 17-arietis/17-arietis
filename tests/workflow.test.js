import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@libsql/client";
const migrationRoot = new URL("../prisma/migrations/", import.meta.url);
const migrationNames = (await readdir(migrationRoot, { withFileTypes: true }))
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
const sql = async (name) =>
  readFile(new URL(`${name}/migration.sql`, migrationRoot), "utf8");

test("resource migration flattens columns and preserves auth, resource links and legacy project stages", async () => {
  const folder = await mkdtemp(
    path.join(tmpdir(), "arietis-workflow-migration-"),
  );
  const db = createClient({
    url: pathToFileURL(path.join(folder, "db.sqlite")).href,
  });
  try {
    await db.executeMultiple(await sql(migrationNames[0]));
    await db.execute({
      sql: "INSERT INTO users(id,email,name,password,role,created_at) VALUES (?,?,?,?,?,?)",
      args: [
        "u",
        "user@example.invalid",
        "原用户",
        "original-hash",
        "member",
        1000,
      ],
    });
    await db.execute(
      "INSERT INTO sessions(token,user_id,expires) VALUES ('digest','u',9999999999999)",
    );
    const video = {
      title: "原视频",
      subtitle: "删除副标题",
      description: "删除说明",
      category: "删除分类",
      year: "2026",
      episode: "EP.1",
      duration: "31:00",
      objectKey: "private/one.mp4",
      subtitleKey: "private/one.vtt",
      poster: "https://example.invalid/cover.png",
      externalUrl: "https://example.invalid/watch",
      tags: ["1080P"],
      publishedAt: "2026-10-18",
    };
    await db.execute({
      sql: "INSERT INTO videos(id,payload) VALUES (?,?)",
      args: ["v", JSON.stringify(video)],
    });
    const project = {
      title: "历史项目",
      episode: "EP.02",
      description: "原说明",
      status: "timing",
      progress: 65,
      stages: [
        { name: "翻译", progress: 100 },
        { name: "时轴", progress: 45 },
        { name: "校对", progress: 0 },
      ],
      updatedAt: "2026-10-15T03:00:00Z",
    };
    await db.execute({
      sql: "INSERT INTO projects(id,payload) VALUES (?,?)",
      args: ["old-project", JSON.stringify(project)],
    });
    for (const name of migrationNames.slice(1).filter((name) => name <= "20261018000000_resource_workflow"))
      await db.executeMultiple(await sql(name));
    const columns = async (table) =>
      (await db.execute(`PRAGMA table_info(${table})`)).rows.map((r) => r.name);
    for (const key of [
      "payload",
      "subtitle",
      "description",
      "category",
      "year",
    ])
      assert.equal((await columns("videos")).includes(key), false);
    for (const key of ["subtitle", "cadence", "featured", "status"])
      assert.equal((await columns("series")).includes(key), false);
    assert.equal((await columns("projects")).includes("payload"), false);
    const row = (await db.execute("SELECT * FROM videos")).rows[0];
    assert.equal(row.id, "v");
    assert.equal(row.title, video.title);
    assert.equal(row.object_key, video.objectKey);
    assert.equal(row.subtitle_key, video.subtitleKey);
    assert.equal(row.series_id, "legacy-series-v");
    assert.equal(row.tags, '["1080P"]');
    assert.equal(row.published_at, "2026-10-18T00:00:00.000Z");
    const account = (await db.execute("SELECT * FROM users WHERE id='u'"))
      .rows[0];
    assert.equal(account.password, "original-hash");
    assert.equal(account.role, "member");
    assert.equal(
      (await db.execute("SELECT * FROM sessions")).rows[0].token,
      "digest",
    );
    const migrated = (await db.execute("SELECT * FROM projects")).rows[0];
    assert.equal(migrated.id, 1);
    assert.equal(migrated.title, "历史项目 · EP.02");
    assert.equal(migrated.description, "原说明");
    assert.equal(migrated.created_by, "legacy-project-owner");
    assert.equal(migrated.status, "in_progress");
    const tasks = (await db.execute("SELECT * FROM tasks ORDER BY id")).rows;
    assert.deepEqual(
      tasks.map((t) => t.stage),
      ["translation", "timing", "proofreading", "encoding"],
    );
    assert.deepEqual(
      tasks.map((t) => t.status),
      ["done", "in_progress", "pending", "pending"],
    );
    assert.ok(
      tasks.every(
        (t) => t.user_id === null && t.start_ms === null && t.end_ms === null,
      ),
    );
    assert.equal(
      (await db.execute("SELECT * FROM task_dependencies")).rows.length,
      3,
    );
    assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
    assert.equal(
      (await db.execute("PRAGMA foreign_keys")).rows[0].foreign_keys,
      1,
    );
    const indexes = (
      await db.execute("PRAGMA index_xinfo(idx_task_files_task_created)")
    ).rows;
    assert.equal(indexes.find((row) => row.name === "created_at").desc, 1);
  } finally {
    db.close();
    await rm(folder, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
});

test("Prisma tasks enforce stage/time constraints, multi-parent dependencies, file versions and database cascades", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "arietis-workflow-prisma-")),
    url = pathToFileURL(path.join(folder, "db.sqlite")).href;
  const bootstrap = createClient({ url });
  try {
    for (const name of migrationNames)
      await bootstrap.executeMultiple(await sql(name));
    bootstrap.close();
    await promisify(execFile)(
      process.execPath,
      [fileURLToPath(new URL("./workflow-checks.js", import.meta.url)), url],
      { timeout: 120000, maxBuffer: 100000 },
    );
  } finally {
    bootstrap.close();
    await rm(folder, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
});
