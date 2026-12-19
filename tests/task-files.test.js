import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { S3Client } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { validateTaskFile } from "../src/lib/files/rules.js";
import { verifyTaskVideo } from "../src/server/services/task-file-content.js";

test("task file formats and size limits", () => {
  for (const [stage, name] of [["translation", "翻译.TXT"], ["timing", "时轴.ass"], ["proofreading", "校对.ASS"], ["encoding", "成片.mp4"]])
    assert.ok(validateTaskFile(stage, name, 12));
  for (const [stage, name, size] of [["translation", "a.ass", 1], ["timing", "a.txt", 1], ["proofreading", "a.exe", 1], ["encoding", "a.txt", 1], ["translation", "../a.txt", 1], ["translation", "a.txt", 0], ["timing", "a.ass", 11 * 1024 ** 2], ["encoding", "a.mp4", 5 * 1024 ** 3]])
    assert.throws(() => validateTaskFile(stage, name, size), { status: 400 });
});

test("video headers must match their declared container", async (t) => {
  Object.assign(process.env, { S3_ENDPOINT: "https://s3.example.com", S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "secret", S3_BUCKET: "private" });
  const samples = {
    ".mp4": ["video/mp4", "000000146674797069736f6d000000006d703432"],
    ".m4v": ["video/x-m4v", "00000014667479704d345620000000006d703432"],
    ".mov": ["video/quicktime", "0000001466747970717420200000000071742020"],
    ".webm": ["video/webm", "1a45dfa3874282847765626d"],
    ".mkv": ["video/x-matroska", "1a45dfa38b4282886d6174726f736b61"],
  };
  t.mock.method(S3Client.prototype, "send", async ({ input }) => {
    assert.equal(input.Range, "bytes=0-4095");
    const header = Buffer.from(samples[input.Key][1], "hex");
    return { Body: Readable.from([header, Buffer.alloc(4096 - header.length)]) };
  });
  for (const [extension, [mime]] of Object.entries(samples)) {
    assert.equal(validateTaskFile("encoding", "film" + extension, 8192).contentType, mime);
    await verifyTaskVideo({ key: extension, size: 8192 }, extension);
  }
  for (const [key, extension] of [[".webm", ".mkv"], [".mov", ".mp4"], [".mp4", ".webm"]])
    await assert.rejects(verifyTaskVideo({ key, size: 8192 }, extension), { status: 400 });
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
  const { prepareTaskUpload, completeTaskUpload, downloadTaskFile } = await import("../src/server/services/task-files.js");
  const { updateVideo, getVideoPage } = await import("../src/server/services/videos.js");
  const { preparePosterUpload } = await import("../src/server/services/posters.js");
  const mp4 = Buffer.alloc(42);
  mp4.writeUInt32BE(20);
  mp4.write("ftypisom", 4);
  mp4.write("mp42", 16);
  mp4.writeUInt32BE(22, 20);
  mp4.write("mdat", 24);
  let body = mp4;
  let size = mp4.length;
  let contentType = "video/mp4";
  const storageCalls = [];
  const subtitleBodies = new Map();
  let duringRead;
  t.mock.method(S3Client.prototype, "send", async (command) => {
    storageCalls.push(command);
    if (command.constructor.name === "HeadObjectCommand") return { ContentLength: size, ContentType: contentType, ETag: '"test"' };
    if (command.constructor.name === "GetObjectCommand") {
      if (duringRead) await duringRead();
      const bytes = subtitleBodies.get(command.input.Key) ?? body;
      return { ContentLength: bytes.length, Body: Readable.from([bytes]) };
    }
    return {};
  });
  const db = getPrisma();
  try {
    const people = await Promise.all(["owner", "other", "reader"].map((id) => db.user.create({ data: { id, name: id, email: `${id}@test.invalid`, role: id === "reader" ? "user" : "member", password: "unused", createdAt: 1n } })));
    const [owner, other, reader] = people;
    const project = await createProject(owner, { title: "Upload project", durationMs: 60000 });
    const task = await joinProject(owner, project.id, { stage: "encoding" });
    await assert.rejects(prepareTaskUpload(other, task.id, { name: "a.mp4", size: 42 }), { status: 403 });
    await assert.rejects(prepareTaskUpload(reader, task.id, { name: "a.mp4", size: 42 }), { status: 403 });
    const upload = await prepareTaskUpload(owner, task.id, {
      name: "a.mp4", size: 42, type: "text/plain", stage: "timing", kind: "text", key: "covers/fake.png",
    });
    assert.equal(new URL(upload.url).searchParams.get("X-Amz-Expires"), "3600");
    assert.equal(new URL(upload.url).searchParams.has("x-amz-checksum-crc32"), false);
    assert.ok(new URL(upload.url).pathname.startsWith("/private/task-files/"));
    assert.ok(new URL(upload.url).searchParams.get("X-Amz-SignedHeaders").includes("if-none-match"));
    assert.deepEqual(upload.headers, { "Content-Type": "video/mp4", "If-None-Match": "*" });
    await assert.rejects(completeTaskUpload(other, upload.ticket), { status: 403 });
    await assert.rejects(completeTaskUpload(owner, upload.ticket + "x"), { status: 400 });
    await assert.rejects(completeTaskUpload(owner, upload.ticket + "."), { status: 400 });
    const admin = { ...owner, role: "admin" };
    const poster = await preparePosterUpload(admin, { resource: "video" }, { size: 12, type: "image/png" });
    await assert.rejects(completeTaskUpload(owner, poster.ticket), { status: 400 });
    await db.project.update({ where: { id: project.id }, data: { status: "paused" } });
    await assert.rejects(completeTaskUpload(owner, upload.ticket), { status: 409 });
    await db.project.update({ where: { id: project.id }, data: { status: "in_progress" } });
    await db.task.update({ where: { id: task.id }, data: { userId: other.id } });
    await assert.rejects(completeTaskUpload(owner, upload.ticket), { status: 403 });
    await db.task.update({ where: { id: task.id }, data: { userId: owner.id } });
    assert.equal(storageCalls.length, 0);
    size = 41;
    await assert.rejects(completeTaskUpload(owner, upload.ticket), { status: 400 });
    assert.equal(await db.taskFile.count(), 0);
    size = 42;
    contentType = "text/plain";
    await assert.rejects(completeTaskUpload(owner, upload.ticket), /文件类型不符/);
    contentType = "video/mp4";
    body = Buffer.alloc(42, "x");
    await assert.rejects(completeTaskUpload(owner, upload.ticket), /容器格式不符/);
    assert.equal(await db.video.count(), 0);
    assert.equal(await db.taskFile.count(), 0);
    body = mp4;
    // The upload was authorized at prepare time and at the start of completion.
    // An assignment change during the S3 read must still stop publication.
    duringRead = () => db.task.update({ where: { id: task.id }, data: { userId: other.id } });
    await assert.rejects(completeTaskUpload(owner, upload.ticket), { status: 403 });
    duringRead = undefined;
    assert.equal(await db.taskFile.count(), 0);
    assert.equal(await db.video.count(), 0);
    await db.task.update({ where: { id: task.id }, data: { userId: owner.id } });
    const first = await completeTaskUpload(owner, upload.ticket);
    const afterSave = storageCalls.length;
    assert.equal(storageCalls.at(-1).input.Range, "bytes=0-4095");
    assert.deepEqual(await completeTaskUpload(owner, upload.ticket), first);
    assert.equal(await db.taskFile.count(), 1);
    const storedFile = await db.taskFile.findFirst();
    assert.equal(new URL(upload.url).pathname, "/private/" + storedFile.storageKey);
    assert.ok(storageCalls.every((command) => command.constructor.name !== "CopyObjectCommand"));
    assert.equal(storageCalls.length, afterSave, "retry uses saved result without further HEAD or GET");
    const page = await getVideoPage(owner, `task-${task.id}`);
    assert.equal(page.canEdit, true);
    assert.equal((await getVideoPage(other, page.video.id)).canEdit, false);
    await updateVideo(owner, page.video.id, { title: "Edited" });
    await assert.rejects(updateVideo(other, page.video.id, { title: "Denied" }), { status: 403 });
    await assert.rejects(updateVideo(owner, page.video.id, { objectKey: "other/private.mp4" }), { status: 403 });
    await assert.rejects(updateVideo(owner, page.video.id, { poster: "https://example.invalid/new.jpg" }), { status: 403 });
    const second = await prepareTaskUpload(owner, task.id, { name: "b.mp4", size: 42 });
    await completeTaskUpload(owner, second.ticket);
    const detail = await getProject(owner, project.id);
    assert.deepEqual(detail.tasks[0].files.map((file) => file.version), [2, 1]);
    assert.equal(detail.tasks[0].status, "pending");
    assert.equal((await getVideoPage(owner, page.video.id)).video.title, "Edited");
    assert.ok((await downloadTaskFile(other, detail.tasks[0].files[0].id)).url);
    await assert.rejects(downloadTaskFile(reader, detail.tasks[0].files[0].id), { status: 403 });
    await assert.rejects(prepareTaskUpload(owner, task.id, { name: "a.txt", size: 42 }), { status: 400 });
    assert.equal((await completeTaskUpload(owner, second.ticket)).videoId, page.video.id);
    assert.deepEqual(await completeTaskUpload(owner, upload.ticket), first);
    const latestVideo = await db.video.findUnique({ where: { id: page.video.id } });
    assert.equal(new URL(second.url).pathname, "/private/" + latestVideo.objectKey);
    await assert.rejects(updateVideo(owner, page.video.id, {}, upload.ticket), { status: 400 });

    for (const [stage, name] of [["translation", "a.txt"], ["timing", "a.ass"], ["proofreading", "b.ass"]]) {
      const textTask = await joinProject(owner, project.id, { stage, startMs: 0, endMs: 60000 });
      await assert.rejects(prepareTaskUpload(owner, textTask.id, { name: "a.mp4", size: 42 }), { status: 400 });
      contentType = "text/plain";
      const text = stage === "translation" ? "翻译正文" : "[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,字幕";
      const validBody = stage === "timing" ? Buffer.from("\uFEFF" + text, "utf16le") : Buffer.from(text);
      size = validBody.length;
      const textUpload = await prepareTaskUpload(owner, textTask.id, {
        name, size, stage: "encoding", kind: "video", contentType: "video/mp4", type: "application/octet-stream",
      });
      assert.equal(textUpload.headers["Content-Type"], "text/plain");
      assert.ok(new URL(textUpload.url).searchParams.get("X-Amz-SignedHeaders").includes("content-type"));
      body = Buffer.alloc(size, stage === "translation" ? 0xff : 0x61);
      await assert.rejects(completeTaskUpload(owner, textUpload.ticket), { status: 400 });
      assert.equal(await db.taskFile.count({ where: { taskId: textTask.id } }), 0);
      body = validBody;
      if (stage === "timing") {
        // Same extension, size and MIME. The original stage must still match.
        await db.task.update({ where: { id: textTask.id }, data: { stage: "proofreading" } });
        await assert.rejects(completeTaskUpload(owner, textUpload.ticket), { status: 400 });
        await db.task.update({ where: { id: textTask.id }, data: { stage } });
      }
      const textResult = await completeTaskUpload(owner, textUpload.ticket);
      assert.equal(textResult.videoId, undefined);
      const stored = await db.taskFile.findUnique({ where: { id: textResult.fileId } });
      assert.equal(stored.mimeType, "text/plain");
      assert.equal(storageCalls.at(-1).input.Range, undefined);
      assert.equal((await completeTaskUpload(owner, textUpload.ticket)).fileId, textResult.fileId);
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
    const reads = storageCalls.length;
    await assert.rejects(subtitleDiff(reader, proof.id, timing.files[0].id, proof.files[0].id), { status: 403 });
    await assert.rejects(subtitleDiff(owner, proof.id, timing.files[0].id, timing.files[0].id), { status: 403 });
    await assert.rejects(subtitleDiff(owner, proof.id, proof.files[0].id, proof.files[0].id), { status: 400 });
    await assert.rejects(subtitleDiffOptions(owner, task.id), { status: 400 });
    const foreignProject = await createProject(owner, { title: "Other project", durationMs: 60000 });
    const foreignTask = await joinProject(owner, foreignProject.id, { stage: "timing", startMs: 0, endMs: 60000 });
    const foreignFile = await db.taskFile.create({ data: { taskId: foreignTask.id, uploadedBy: owner.id, version: 1, originalName: "foreign.ass", storageKey: "foreign.ass", sizeBytes: 42n } });
    await assert.rejects(subtitleDiff(owner, proof.id, foreignFile.id, proof.files[0].id), { status: 403 });
    assert.equal(storageCalls.length, reads, "invalid comparisons never read storage");
    subtitleBodies.set(proof.files[0].storageKey, Buffer.from("not ass"));
    await assert.rejects(subtitleDiff(owner, proof.id, timing.files[0].id, proof.files[0].id), { status: 400 });

    const previousVideo = await db.video.findUnique({ where: { id: page.video.id } });
    contentType = "video/mp4";
    body = mp4;
    size = mp4.length;
    const retryUpload = await prepareTaskUpload(owner, task.id, { name: "retry.mp4", size: 42 });
    await db.$executeRawUnsafe("CREATE TRIGGER reject_test_video BEFORE UPDATE ON videos BEGIN SELECT RAISE(ABORT, 'test_video_failure'); END");
    try {
      await assert.rejects(completeTaskUpload(owner, retryUpload.ticket));
      assert.equal(await db.taskFile.count({ where: { taskId: task.id } }), 2);
      assert.equal((await db.video.findUnique({ where: { id: page.video.id } })).objectKey, previousVideo.objectKey);
    } finally {
      await db.$executeRawUnsafe("DROP TRIGGER reject_test_video");
    }
    await completeTaskUpload(owner, retryUpload.ticket);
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
