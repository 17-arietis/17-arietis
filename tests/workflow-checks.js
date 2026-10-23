// Run native libSQL transactions in their own process so Windows can release
// every transaction connection before the parent removes the fixture file.
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
const db = new PrismaClient({
  adapter: new PrismaLibSQL({ url: process.argv[2] }),
});
try {
  const user = await db.user.create({
    data: {
      id: "member",
      email: "member@example.invalid",
      name: "成员",
      password: "unused",
      role: "member",
      createdAt: 1n,
    },
  });
  const project = await db.project.create({
    data: { title: "一期视频", createdBy: user.id },
  });
  assert.equal(project.status, "in_progress");
  assert.ok(project.id > 0);
  assert.ok(project.createdAt instanceof Date);
  await assert.rejects(() =>
    db.project.create({ data: { title: "错误引用", createdBy: "missing" } }),
  );
  await assert.rejects(() =>
    db.task.create({ data: { projectId: project.id, stage: "invalid" } }),
  );
  await assert.rejects(() =>
    db.task.create({
      data: { projectId: project.id, stage: "translation", status: "invalid" },
    }),
  );
  await assert.rejects(() =>
    db.task.create({
      data: {
        projectId: project.id,
        stage: "translation",
        startMs: 100n,
        endMs: 50n,
      },
    }),
  );
  const first = await db.task.create({
    data: {
      projectId: project.id,
      stage: "timing",
      userId: user.id,
      startMs: 0n,
      endMs: 180000n,
      status: "done",
    },
  });
  const second = await db.task.create({
    data: {
      projectId: project.id,
      stage: "timing",
      startMs: 180000n,
      endMs: 360000n,
      status: "submitted",
    },
  });
  const proof = await db.task.create({
    data: {
      projectId: project.id,
      stage: "proofreading",
      startMs: 0n,
      endMs: 360000n,
    },
  });
  const final = await db.task.create({
    data: { projectId: project.id, stage: "encoding" },
  });
  assert.equal(final.startMs, null);
  assert.equal(final.status, "pending");
  await db.taskDependency.createMany({
    data: [
      { taskId: proof.id, dependsOnTaskId: first.id },
      { taskId: proof.id, dependsOnTaskId: second.id },
      { taskId: final.id, dependsOnTaskId: proof.id },
    ],
  });
  const graph = await db.task.findUnique({
    where: { id: proof.id },
    include: {
      dependencies: { include: { dependsOnTask: true } },
      dependents: true,
    },
  });
  assert.equal(graph.dependencies.length, 2);
  assert.equal(graph.dependents[0].taskId, final.id);
  await assert.rejects(() =>
    db.taskDependency.create({
      data: { taskId: proof.id, dependsOnTaskId: proof.id },
    }),
  );
  await assert.rejects(() =>
    db.taskDependency.create({
      data: { taskId: proof.id, dependsOnTaskId: first.id },
    }),
  );
  await assert.rejects(() =>
    db.taskDependency.create({
      data: { taskId: proof.id, dependsOnTaskId: 2147483647 },
    }),
  );
  const file = {
    taskId: proof.id,
    uploadedBy: user.id,
    version: 1,
    originalName: "part01.ass",
    storageKey: "work/part01-v1.ass",
    sizeBytes: 512n,
    mimeType: "text/plain",
  };
  await db.taskFile.create({ data: file });
  await db.taskFile.create({
    data: {
      ...file,
      version: 2,
      originalName: "part01_fix.ass",
      storageKey: "work/part01-v2.ass",
    },
  });
  assert.equal(await db.taskFile.count({ where: { taskId: proof.id } }), 2);
  await assert.rejects(() =>
    db.taskFile.create({ data: { ...file, storageKey: "duplicate-version" } }),
  );
  await assert.rejects(() =>
    db.taskFile.create({ data: { ...file, version: 3 } }),
  );
  await assert.rejects(() =>
    db.taskFile.create({
      data: { ...file, version: 0, storageKey: "bad-version" },
    }),
  );
  await assert.rejects(() =>
    db.taskFile.create({
      data: { ...file, version: 3, storageKey: "bad-size", sizeBytes: -1n },
    }),
  );
  await assert.rejects(() =>
    db.taskFile.create({
      data: {
        ...file,
        version: 3,
        storageKey: "bad-uploader",
        uploadedBy: "missing",
      },
    }),
  );
  await assert.rejects(() => db.user.delete({ where: { id: user.id } }));
  await db.task.delete({ where: { id: proof.id } });
  assert.equal(await db.taskFile.count(), 0);
  assert.equal(await db.taskDependency.count(), 0);
  await db.project.delete({ where: { id: project.id } });
  assert.equal(await db.task.count(), 0);
  await db.user.delete({ where: { id: user.id } });
} finally {
  await db.$disconnect();
}
