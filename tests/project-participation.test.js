import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@libsql/client";
import {
  missingRanges,
  parseTimecode,
  formatTimecode,
} from "../src/lib/workflow.js";

const migrations = new URL("../prisma/migrations/", import.meta.url);
const names = (await readdir(migrations, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const sql = (name) =>
  readFile(new URL(`${name}/migration.sql`, migrations), "utf8");

test("timecodes and coverage preserve adjacent intervals and expose real gaps", () => {
  assert.equal(parseTimecode("01:02:03.004"), 3723004);
  assert.equal(parseTimecode("05:00"), 300000);
  assert.equal(formatTimecode(3723004), "01:02:03.004");
  for (const value of [
    "-1:00",
    "01:60:00",
    "01:00:99",
    "",
    "NaN",
    "0x10",
    "00:01.1234",
  ])
    assert.equal(parseTimecode(value), null);
  assert.deepEqual(
    missingRanges(20, 80, [
      { startMs: 0, endMs: 30 },
      { startMs: 40, endMs: 50 },
      { startMs: 50, endMs: 100 },
    ]),
    [{ startMs: 30, endMs: 40 }],
  );
  assert.deepEqual(
    missingRanges(20, 80, [
      { startMs: 0, endMs: 50 },
      { startMs: 50, endMs: 100 },
    ]),
    [],
  );
});

test("participation migration preserves legacy ownership, null ranges, dependencies and file versions", async () => {
  const folder = await mkdtemp(
    path.join(tmpdir(), "arietis-participation-migration-"),
  );
  const db = createClient({
    url: pathToFileURL(path.join(folder, "test.sqlite")).href,
  });
  try {
    for (const name of names.filter(
      (name) => name < "20261025000000_project_participation",
    ))
      await db.executeMultiple(await sql(name));
    await db.execute(
      "INSERT INTO users(id,email,name,password,role,created_at) VALUES ('legacy','legacy@example.invalid','legacy','disabled','guest',1)",
    );
    await db.execute(
      "INSERT INTO projects(id,title,created_by) VALUES(7,'legacy','legacy')",
    );
    await db.execute(
      "INSERT INTO tasks(id,project_id,stage,status) VALUES(11,7,'translation','done'),(12,7,'timing','pending')",
    );
    await db.execute("INSERT INTO task_dependencies VALUES(12,11)");
    await db.execute(
      "INSERT INTO task_files(task_id,uploaded_by,version,original_name,storage_key,size_bytes) VALUES(11,'legacy',1,'part.txt','work/legacy.txt',10)",
    );
    await db.executeMultiple(await sql("20261025000000_project_participation"));
    assert.equal(
      (await db.execute("SELECT duration_ms FROM projects WHERE id=7")).rows[0]
        .duration_ms,
      null,
    );
    assert.equal(
      (await db.execute("SELECT COUNT(*) n FROM tasks")).rows[0].n,
      2,
    );
    assert.equal(
      (await db.execute("SELECT COUNT(*) n FROM task_dependencies")).rows[0].n,
      1,
    );
    assert.equal(
      (await db.execute("SELECT COUNT(*) n FROM task_files")).rows[0].n,
      1,
    );
    assert.deepEqual((await db.execute("PRAGMA foreign_key_check")).rows, []);
    for (const query of [
      "UPDATE projects SET status='unknown' WHERE id=7",
      "UPDATE projects SET duration_ms=0 WHERE id=7",
      "UPDATE tasks SET start_ms=0 WHERE id=11",
      "UPDATE tasks SET start_ms=-1,end_ms=10 WHERE id=11",
    ])
      await assert.rejects(db.execute(query));
    await db.execute("UPDATE projects SET duration_ms=100 WHERE id=7");
    await db.execute("UPDATE tasks SET start_ms=0,end_ms=50 WHERE id=11");
    await assert.rejects(
      db.execute(
        "INSERT INTO tasks(project_id,stage,start_ms,end_ms) VALUES(7,'translation',20,70)",
      ),
    );
    await db.execute(
      "INSERT INTO tasks(project_id,stage,start_ms,end_ms) VALUES(7,'translation',50,100)",
    );
    await assert.rejects(
      db.execute(
        "INSERT INTO tasks(project_id,stage,start_ms,end_ms) VALUES(7,'encoding',0,50)",
      ),
    );
    await assert.rejects(
      db.execute("UPDATE projects SET duration_ms=20 WHERE id=7"),
    );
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

test("services enforce project permissions, complete workflow, resets, membership and concurrent claims", async () => {
  const folder = await mkdtemp(
    path.join(tmpdir(), "arietis-participation-services-"),
  );
  const url = pathToFileURL(path.join(folder, "test.sqlite")).href;
  const db = createClient({ url });
  try {
    for (const name of names) await db.executeMultiple(await sql(name));
    db.close();
    const result = await promisify(execFile)(
      process.execPath,
      [
        fileURLToPath(
          new URL("./project-participation-checks.js", import.meta.url),
        ),
        url,
      ],
      { timeout: 120000, maxBuffer: 200000 },
    );
    assert.match(result.stdout, /participation checks passed/);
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
