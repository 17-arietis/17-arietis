import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
process.env.DATABASE_URL = process.argv[2];
process.env.TURSO_AUTH_TOKEN = "";
delete process.env.VERCEL;
const { getPrisma, closeDatabase } = await import("../src/server/db/client.js");
const { createProject, updateProject, listProjects, getProject } = await import(
  "../src/server/services/projects.js"
);
const { joinProject, updateTask, changeTaskStatus } = await import(
  "../src/server/services/tasks.js"
);
const db = getPrisma();
try {
  const people = {};
  for (const [id, role] of [
    ["a", "member"],
    ["b", "member"],
    ["admin", "admin"],
    ["reader", "user"],
  ])
    people[id] = await db.user.create({
      data: {
        id,
        role,
        email: `${id}@example.invalid`,
        name: id,
        password: "unused",
        createdAt: 1n,
      },
    });
  const { a, b, admin, reader } = people;
  await assert.rejects(createProject(a, { title: "missing duration" }), {
    status: 400,
  });
  await assert.rejects(
    createProject(reader, { title: "forbidden", durationMs: 600000 }),
    { status: 403 },
  );
  const project = await createProject(a, {
    title: "Workflow",
    durationMs: 600000,
    createdBy: "admin",
  });
  assert.equal(project.createdBy, a.id);
  await assert.rejects(
    updateProject(b, project.id, { title: "unauthorized" }),
    { status: 403 },
  );
  assert.equal(
    (await updateProject(admin, project.id, { title: "Updated" })).title,
    "Updated",
  );
  assert.equal((await getProject(b, project.id)).permissions.canEdit, false);
  assert.equal((await getProject(admin, project.id)).permissions.canEdit, true);
  for (const run of [
    () => getProject(reader, project.id),
    () => listProjects(reader),
    () =>
      joinProject(reader, project.id, {
        stage: "translation",
        startMs: 0,
        endMs: 1,
      }),
  ])
    await assert.rejects(run(), { status: 403 });
  await assert.rejects(joinProject(null, project.id, {}), { status: 401 });
  await assert.rejects(
    joinProject(a, project.id, {
      stage: "translation",
      startMs: 0,
      endMs: 10,
      userId: b.id,
    }),
    { status: 400 },
  );
  await assert.rejects(
    joinProject(a, project.id, {
      stage: "translation",
      startMs: 0,
      endMs: 600001,
    }),
    { status: 400 },
  );
  await assert.rejects(
    joinProject(a, project.id, {
      stage: "translation",
      startMs: "0",
      endMs: 1,
    }),
    { status: 400 },
  );
  const timing = await joinProject(b, project.id, {
    stage: "timing",
    startMs: 0,
    endMs: 600000,
  });
  const proof = await joinProject(a, project.id, {
    stage: "proofreading",
    startMs: 0,
    endMs: 600000,
  });
  const encoding = await joinProject(b, project.id, {
    stage: "encoding",
    startMs: 1,
    endMs: 2,
  });
  let detail = await getProject(b, project.id);
  assert.equal(
    detail.tasks.find((task) => task.id === encoding.id).endMs,
    600000,
  );
  assert.deepEqual(
    detail.tasks.find((task) => task.id === timing.id).missingRanges,
    [{ startMs: 0, endMs: 600000 }],
  );
  await assert.rejects(
    changeTaskStatus(b, timing.id, { status: "in_progress" }),
    { status: 409 },
  );
  const first = await joinProject(a, project.id, {
    stage: "translation",
    startMs: 0,
    endMs: 180000,
  });
  const second = await joinProject(b, project.id, {
    stage: "translation",
    startMs: 180000,
    endMs: 600000,
  });
  assert.equal(
    (
      await joinProject(a, project.id, {
        stage: "translation",
        startMs: 0,
        endMs: 180000,
      })
    ).id,
    first.id,
  );
  await assert.rejects(
    joinProject(b, project.id, {
      stage: "translation",
      startMs: 100,
      endMs: 200000,
    }),
    { status: 409 },
  );
  detail = await getProject(a, project.id);
  assert.equal(
    detail.tasks.find((task) => task.id === timing.id).dependencies.length,
    2,
  );
  assert.equal(
    await db.taskDependency.count({ where: { taskId: timing.id } }),
    2,
  );
  assert.equal((await listProjects(a, { scope: "participating" })).length, 1);
  assert.equal((await listProjects(b, { scope: "published" })).length, 0);
  await assert.rejects(changeTaskStatus(a, first.id, { status: "done" }), {
    status: 409,
  });
  await assert.rejects(
    changeTaskStatus(b, first.id, { status: "in_progress" }),
    { status: 403 },
  );
  await changeTaskStatus(a, first.id, { status: "in_progress" });
  await changeTaskStatus(a, first.id, { status: "done" });
  await assert.rejects(
    changeTaskStatus(b, timing.id, { status: "in_progress" }),
    { status: 409 },
  );
  await assert.rejects(updateProject(a, project.id, { status: "completed" }), {
    status: 409,
  });
  for (const [owner, task] of [
    [b, second],
    [b, timing],
    [a, proof],
    [b, encoding],
  ]) {
    await changeTaskStatus(owner, task.id, { status: "in_progress" });
    await changeTaskStatus(owner, task.id, { status: "done" });
  }
  assert.equal((await getProject(a, project.id)).canFinish, true);
  await updateProject(a, project.id, { status: "completed" });
  await assert.rejects(joinProject(admin, project.id, { stage: "encoding" }), {
    status: 409,
  });
  await updateProject(admin, project.id, { status: "in_progress" });
  await assert.rejects(changeTaskStatus(a, first.id, { status: "pending" }), {
    status: 403,
  });
  await assert.rejects(
    changeTaskStatus(admin, first.id, { status: "pending" }),
    { status: 409 },
  );
  await db.taskFile.create({
    data: {
      taskId: first.id,
      uploadedBy: a.id,
      version: 1,
      originalName: "part.txt",
      storageKey: "work/one.txt",
      sizeBytes: 10n,
    },
  });
  await changeTaskStatus(admin, first.id, { status: "pending", cascade: true });
  assert.equal(
    (await db.task.findUnique({ where: { id: second.id } })).status,
    "done",
  );
  for (const task of [first, timing, proof, encoding])
    assert.equal(
      (await db.task.findUnique({ where: { id: task.id } })).status,
      "pending",
    );
  assert.equal(await db.taskFile.count({ where: { taskId: first.id } }), 1);
  await updateTask(a, first.id, { startMs: 0, endMs: 120000 });
  assert.deepEqual(
    (await getProject(a, project.id)).tasks.find(
      (task) => task.id === timing.id,
    ).missingRanges,
    [{ startMs: 120000, endMs: 180000 }],
  );
  await assert.rejects(updateTask(a, first.id, { userId: b.id }), {
    status: 403,
  });
  await assert.rejects(updateTask(admin, first.id, { userId: reader.id }), {
    status: 400,
  });
  await updateTask(admin, first.id, { userId: b.id });
  await assert.rejects(
    changeTaskStatus(a, first.id, { status: "in_progress" }),
    { status: 403 },
  );
  await updateTask(admin, first.id, { userId: null });
  assert.equal(
    (
      await joinProject(a, project.id, {
        stage: "translation",
        startMs: 0,
        endMs: 120000,
      })
    ).id,
    first.id,
  );
  await assert.rejects(
    updateProject(admin, project.id, { durationMs: 100000 }),
    { status: 409 },
  );
  await updateProject(a, project.id, { durationMs: 700000 });
  assert.equal(
    (await db.task.findUnique({ where: { id: encoding.id } })).endMs,
    700000n,
  );
  await updateProject(a, project.id, { status: "paused" });
  await assert.rejects(
    changeTaskStatus(a, first.id, { status: "in_progress" }),
    { status: 409 },
  );
  await updateProject(a, project.id, { status: "in_progress" });
  await db.user.update({ where: { id: a.id }, data: { role: "user" } });
  await assert.rejects(
    changeTaskStatus(a, first.id, { status: "in_progress" }),
    { status: 403 },
  );
  await assert.rejects(
    changeTaskStatus(admin, first.id, { status: "in_progress" }),
    { status: 409 },
  );
  assert.equal(
    (await getProject(admin, project.id)).tasks.find(
      (task) => task.id === first.id,
    ).permissions.canStart,
    false,
  );
  await assert.rejects(updateProject(a, project.id, { title: "stale role" }), {
    status: 403,
  });
  await db.user.update({ where: { id: a.id }, data: { role: "member" } });

  const gapProject = await createProject(a, {
    title: "Do not mistake task count for completion",
    durationMs: 100,
  });
  const small = await joinProject(a, gapProject.id, {
    stage: "translation",
    startMs: 0,
    endMs: 20,
  });
  await changeTaskStatus(a, small.id, { status: "in_progress" });
  await changeTaskStatus(a, small.id, { status: "done" });
  assert.equal((await getProject(a, gapProject.id)).progress, 100);
  assert.equal((await getProject(a, gapProject.id)).canFinish, false);
  await assert.rejects(
    updateProject(a, gapProject.id, { status: "completed" }),
    { status: 409 },
  );

  const race = await createProject(admin, {
    title: "Concurrent claims",
    durationMs: 100,
  });
  const runner = fileURLToPath(
    new URL("./project-claim-check.js", import.meta.url),
  );
  const results = await Promise.all(
    [a, b].map((actor) =>
      promisify(execFile)(
        process.execPath,
        [runner, process.argv[2], String(race.id), actor.id],
        { timeout: 30000 },
      ),
    ),
  );
  assert.deepEqual(results.map((result) => result.stdout.trim()).sort(), [
    "conflict",
    "ok",
  ]);
  assert.equal(await db.task.count({ where: { projectId: race.id } }), 1);
  const parallel = await createProject(admin, {
    title: "Concurrent adjacent ranges",
    durationMs: 100,
  });
  const adjacent = await Promise.all(
    [a, b].map((actor, index) =>
      promisify(execFile)(
        process.execPath,
        [
          runner,
          process.argv[2],
          String(parallel.id),
          actor.id,
          String(index * 50),
          String((index + 1) * 50),
        ],
        { timeout: 60000 },
      ),
    ),
  );
  assert.deepEqual(
    adjacent.map((result) => result.stdout.trim()),
    ["ok", "ok"],
    adjacent.map((result) => result.stderr).join("\n"),
  );
  assert.equal(await db.task.count({ where: { projectId: parallel.id } }), 2);
  assert.deepEqual(await db.$queryRawUnsafe("PRAGMA foreign_key_check"), []);
  const serialized = JSON.stringify(await getProject(admin, project.id));
  assert.equal(serialized.includes('"password"'), false);
  assert.equal(serialized.includes('"email"'), false);
  console.log("participation checks passed");
} finally {
  await closeDatabase();
}
