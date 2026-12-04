import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { S3Client } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { validateTaskFile } from "../src/lib/task-files.js";

test("task file formats and size limits", () => {
  for (const [stage, name] of [["translation", "翻译.TXT"], ["timing", "时轴.ass"], ["proofreading", "校对.ASS"], ["encoding", "成片.mp4"]])
    assert.ok(validateTaskFile(stage, name, 12));
  for (const [stage, name, size] of [["translation", "a.ass", 1], ["timing", "a.txt", 1], ["proofreading", "a.exe", 1], ["encoding", "a.txt", 1], ["translation", "../a.txt", 1], ["translation", "a.txt", 0], ["timing", "a.ass", 11 * 1024 ** 2], ["encoding", "a.mp4", 5 * 1024 ** 3]])
    assert.throws(() => validateTaskFile(stage, name, size), { status: 400 });
});

test("uploads verify ownership, persist versions and grant only the encoding owner video editing", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "arietis-files-"));
  process.env.DATABASE_URL = pathToFileURL(path.join(directory, "test.sqlite")).href;
  process.env.TURSO_AUTH_TOKEN = "";
  delete process.env.VERCEL;
  Object.assign(process.env, { S3_ENDPOINT: "https://s3.example.com", S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "secret", S3_BUCKET: "private" });
  const bootstrap = createClient({ url: process.env.DATABASE_URL });
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  for (const name of (await readdir(migrations, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort())
    await bootstrap.executeMultiple(await readFile(new URL(`${name}/migration.sql`, migrations), "utf8"));
  bootstrap.close();
  const { getPrisma, closeDatabase } = await import("../src/server/db/client.js");
  const { createProject, getProject } = await import("../src/server/services/projects.js");
  const { joinProject } = await import("../src/server/services/tasks.js");
  const { prepareUpload, completeTaskVideoUpload, completeTaskTextUpload, downloadTaskFile } = await import("../src/server/services/task-files.js");
  const { updateVideo, getVideoPage } = await import("../src/server/services/videos.js");
  let size = 42;
  const subtitleBodies = new Map();
  let subtitleReads = 0;
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name === "HeadObjectCommand") return { ContentLength: size, ETag: '"test"' };
    if (command.constructor.name === "GetObjectCommand") {
      subtitleReads++;
      const body = subtitleBodies.get(command.input.Key) || Buffer.from("invalid ass");
      return { ContentLength: body.length, Body: Readable.from([body]) };
    }
    return {};
  });
  const db = getPrisma();
  try {
    const people = await Promise.all(["owner", "other", "reader"].map((id) => db.user.create({ data: { id, name: id, email: `${id}@test.invalid`, role: id === "reader" ? "user" : "member", password: "unused", createdAt: 1n } })));
    const [owner, other, reader] = people;
    const project = await createProject(owner, { title: "Upload project", durationMs: 60000 });
    const task = await joinProject(owner, project.id, { stage: "encoding" });
    await assert.rejects(prepareUpload(other, task.id, { name: "a.mp4", size: 42 }, "video"), { status: 403 });
    await assert.rejects(prepareUpload(reader, task.id, { name: "a.mp4", size: 42 }, "video"), { status: 403 });
    const upload = await prepareUpload(owner, task.id, { name: "a.mp4", size: 42 }, "video");
    assert.equal(new URL(upload.url).searchParams.get("X-Amz-Expires"), "3600");
    assert.equal(new URL(upload.url).searchParams.has("x-amz-checksum-crc32"), false);
    await assert.rejects(completeTaskVideoUpload(other, upload.ticket), { status: 403 });
    await assert.rejects(completeTaskVideoUpload(owner, upload.ticket + "x"), { status: 400 });
    size = 41;
    await assert.rejects(completeTaskVideoUpload(owner, upload.ticket), { status: 400 });
    assert.equal(await db.taskFile.count(), 0);
    size = 42;
    await completeTaskVideoUpload(owner, upload.ticket);
    await completeTaskVideoUpload(owner, upload.ticket);
    assert.equal(await db.taskFile.count(), 1);
    const page = await getVideoPage(owner, `task-${task.id}`);
    assert.equal(page.canEdit, true);
    assert.equal((await getVideoPage(other, page.video.id)).canEdit, false);
    await updateVideo(owner, page.video.id, { title: "Edited" });
    await assert.rejects(updateVideo(other, page.video.id, { title: "Denied" }), { status: 403 });
    await assert.rejects(updateVideo(owner, page.video.id, { objectKey: "other/private.mp4" }), { status: 403 });
    const second = await prepareUpload(owner, task.id, { name: "b.mp4", size: 42 }, "video");
    await completeTaskVideoUpload(owner, second.ticket);
    const detail = await getProject(owner, project.id);
    assert.deepEqual(detail.tasks[0].files.map((file) => file.version), [2, 1]);
    assert.equal(detail.tasks[0].status, "pending");
    assert.equal((await getVideoPage(owner, page.video.id)).video.title, "Edited");
    assert.ok((await downloadTaskFile(other, detail.tasks[0].files[0].id)).url);
    await assert.rejects(downloadTaskFile(reader, detail.tasks[0].files[0].id), { status: 403 });
    await assert.rejects(prepareUpload(owner, task.id, { name: "a.txt", size: 42 }, "text"), { status: 400 });
    await assert.rejects(completeTaskTextUpload(owner, upload.ticket), { status: 400 });
    assert.equal((await completeTaskVideoUpload(owner, second.ticket)).videoId, page.video.id);

    for (const [stage, name] of [["translation", "a.txt"], ["timing", "a.ass"], ["proofreading", "b.ass"]]) {
      const textTask = await joinProject(owner, project.id, { stage, startMs: 0, endMs: 60000 });
      await assert.rejects(prepareUpload(owner, textTask.id, { name: "a.mp4", size: 42 }, "video"), { status: 400 });
      const textUpload = await prepareUpload(owner, textTask.id, { name, size: 42 }, "text");
      await assert.rejects(completeTaskVideoUpload(owner, textUpload.ticket), { status: 400 });
      const textResult = await completeTaskTextUpload(owner, textUpload.ticket);
      assert.equal(textResult.videoId, undefined);
      assert.equal((await completeTaskTextUpload(owner, textUpload.ticket)).fileId, textResult.fileId);
      assert.equal(await db.taskFile.count({ where: { taskId: textTask.id } }), 1);
    }
    assert.equal(await db.video.count(), 1);

    const { subtitleDiffOptions, subtitleDiff } = await import("../src/server/services/subtitle-diff.js");
    const proof = await db.task.findFirst({ where: { projectId: project.id, stage: "proofreading" }, include: { files: true } });
    const timing = await db.task.findFirst({ where: { projectId: project.id, stage: "timing" }, include: { files: true } });
    const sample = text => `[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,${text}`;
    subtitleBodies.set(proof.files[0].storageKey, Buffer.from(sample("今天排练")));
    subtitleBodies.set(timing.files[0].storageKey, Buffer.from("\uFEFF" + sample("今天练习"), "utf16le"));
    assert.equal((await subtitleDiffOptions(other, proof.id)).files.length, 2);
    const compared = await subtitleDiff(other, proof.id, timing.files[0].id, proof.files[0].id);
    assert.equal(compared.counts.modified, 1);
    assert.equal(compared.partial, false);
    await db.task.update({ where: { id: timing.id }, data: { endMs: 30000n } });
    const partial = await subtitleDiff(owner, proof.id, timing.files[0].id, proof.files[0].id);
    assert.deepEqual(partial.range, { startMs: 0, endMs: 30000 });
    assert.equal(partial.partial, true);
    const reads = subtitleReads;
    await assert.rejects(subtitleDiff(reader, proof.id, timing.files[0].id, proof.files[0].id), { status: 403 });
    await assert.rejects(subtitleDiff(owner, proof.id, timing.files[0].id, timing.files[0].id), { status: 403 });
    await assert.rejects(subtitleDiff(owner, proof.id, proof.files[0].id, proof.files[0].id), { status: 400 });
    await assert.rejects(subtitleDiffOptions(owner, task.id), { status: 400 });
    const foreignProject = await createProject(owner, { title: "Other project", durationMs: 60000 });
    const foreignTask = await joinProject(owner, foreignProject.id, { stage: "timing", startMs: 0, endMs: 60000 });
    const foreignFile = await db.taskFile.create({ data: { taskId: foreignTask.id, uploadedBy: owner.id, version: 1, originalName: "foreign.ass", storageKey: "foreign.ass", sizeBytes: 42n } });
    await assert.rejects(subtitleDiff(owner, proof.id, foreignFile.id, proof.files[0].id), { status: 403 });
    assert.equal(subtitleReads, reads, "invalid comparisons never read storage");
    subtitleBodies.set(proof.files[0].storageKey, Buffer.from("not ass"));
    await assert.rejects(subtitleDiff(owner, proof.id, timing.files[0].id, proof.files[0].id), { status: 400 });

    const previousVideo = await db.video.findUnique({ where: { id: page.video.id } });
    const retryUpload = await prepareUpload(owner, task.id, { name: "retry.mp4", size: 42 }, "video");
    await db.$executeRawUnsafe("CREATE TRIGGER reject_test_video BEFORE UPDATE ON videos BEGIN SELECT RAISE(ABORT, 'test_video_failure'); END");
    try {
      await assert.rejects(completeTaskVideoUpload(owner, retryUpload.ticket));
      assert.equal(await db.taskFile.count({ where: { taskId: task.id } }), 2);
      assert.equal((await db.video.findUnique({ where: { id: page.video.id } })).objectKey, previousVideo.objectKey);
    } finally {
      await db.$executeRawUnsafe("DROP TRIGGER reject_test_video");
    }
    await completeTaskVideoUpload(owner, retryUpload.ticket);
    assert.equal(await db.taskFile.count({ where: { taskId: task.id } }), 3);
  } finally {
    await closeDatabase();
    await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch((error) => {
      // libSQL can retain a Windows file handle until process exit; don't mask assertions.
      if (process.platform !== "win32" || error.code !== "EBUSY") throw error;
      t.diagnostic("Windows retained the temporary SQLite handle; cleanup deferred to the OS.");
    });
  }
});
