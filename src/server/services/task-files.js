import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { projectTransaction } from "./projects.js";
import { requireRole } from "../../lib/roles.js";
import { fail } from "../../lib/errors.js";
import { integerId } from "../validation.js";
import { validateTaskFile } from "../../lib/task-files.js";
import {
  s3StorageConfig,
  signTaskUpload,
  finalizeTaskUpload,
  getS3SignedObjectUrl,
} from "../storage.js";

function signature(payload) {
  return createHmac("sha256", s3StorageConfig().secretAccessKey)
    .update(`task-upload:${payload}`)
    .digest("base64url");
}

function assertUpload(user, task, project) {
  requireRole(user, "member");
  if (user.role !== "admin" && task.userId !== user.id)
    throw fail(403, "只能上传自己负责的任务成果");
  if (project.status !== "in_progress") throw fail(409, "项目当前未开放制作");
}

function assertUploadKind(task, kind) {
  const allowed = kind === "video"
    ? task.stage === "encoding"
    : ["translation", "timing", "proofreading"].includes(task.stage);
  if (!allowed) throw fail(400, "上传入口与任务工序不符");
}

export async function prepareUpload(user, taskId, input, kind) {
  requireRole(user, "member");
  const task = await getPrisma().task.findUnique({
    where: { id: integerId(taskId, "任务") },
    include: { project: true },
  });
  if (!task) throw fail(404, "任务不存在");
  assertUpload(user, task, task.project);
  assertUploadKind(task, kind);
  const ext = validateTaskFile(task.stage, input?.name, input?.size);
  const key = `task-files/${task.id}/${randomUUID()}${ext}`;
  const contentType =
    ext === ".txt"
      ? "text/plain"
      : ext === ".mp4"
        ? "video/mp4"
        : ext === ".webm"
          ? "video/webm"
          : "application/octet-stream";
  const payload = Buffer.from(
    JSON.stringify({
      taskId: task.id,
      kind,
      userId: user.id,
      name: input.name,
      size: input.size,
      key,
      contentType,
      expires: Date.now() + 3600000,
    }),
  ).toString("base64url");
  return {
    url: await signTaskUpload(`pending/${key}`, input.size, contentType),
    contentType,
    ticket: `${payload}.${signature(payload)}`,
  };
}

export async function completeTaskTextUpload(user, ticket) {
  return completeUpload(user, ticket, "text", async () => {});
}

export async function completeTaskVideoUpload(user, ticket) {
  return completeUpload(user, ticket, "video", async (tx, project, task, file) => {
    // The task file and the display-page source must commit together.
    await tx.video.upsert({
      where: { id: `task-${task.id}` },
      create: { id: `task-${task.id}`, title: project.title, objectKey: file.storageKey },
      update: { objectKey: file.storageKey },
    });
  });
}

function uploadResult(kind, taskId, fileId) {
  return { ok: true, fileId, ...(kind === "video" ? { videoId: `task-${taskId}` } : {}) };
}

async function completeUpload(user, ticket, kind, afterSave) {
  requireRole(user, "member");
  if (typeof ticket !== "string" || ticket.length > 4000)
    throw fail(400, "上传凭据无效");
  const [payload, mac, extra] = ticket.split(".");
  const expected = signature(payload || "");
  if (
    extra ||
    !/^[A-Za-z0-9_-]{43}$/.test(mac || "") ||
    !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
  )
    throw fail(400, "上传凭据无效");
  const data = JSON.parse(Buffer.from(payload, "base64url").toString());
  if (data.kind !== kind) throw fail(400, "上传凭据与上传入口不符");
  if (data.userId !== user.id || data.expires < Date.now())
    throw fail(403, "上传凭据已过期，请重新上传");
  const db = getPrisma();
  const task = await db.task.findUnique({
    where: { id: data.taskId },
    include: { project: true },
  });
  if (!task) throw fail(404, "任务不存在");
  assertUpload(user, task, task.project);
  assertUploadKind(task, kind);
  validateTaskFile(task.stage, data.name, data.size);
  // Copy to an immutable final key; the upload URL only permits overwriting the staging object.
  const finalized = {
    taskId: task.id,
    storageKey: { startsWith: `${data.key}/` },
  };
  const existing = await db.taskFile.findFirst({ where: finalized });
  if (existing) return uploadResult(kind, task.id, existing.id);
  const finalKey = `${data.key}/${randomUUID()}${data.key.slice(data.key.lastIndexOf("."))}`;
  await finalizeTaskUpload(`pending/${data.key}`, finalKey, data.size);
  return projectTransaction(
    user,
    task.projectId,
    async (tx, project, actor) => {
      const current = project.tasks.find((item) => item.id === task.id);
      if (!current) throw fail(404, "任务不存在");
      assertUpload(actor, current, project);
      assertUploadKind(current, kind);
      const saved = await tx.taskFile.findFirst({ where: finalized });
      if (saved) return uploadResult(kind, task.id, saved.id);
      const latest = await tx.taskFile.findFirst({
        where: { taskId: task.id },
        orderBy: { version: "desc" },
      });
      const file = await tx.taskFile.create({
        data: {
          taskId: task.id,
          uploadedBy: actor.id,
          version: (latest?.version || 0) + 1,
          originalName: data.name,
          storageKey: finalKey,
          sizeBytes: BigInt(data.size),
          mimeType: data.contentType,
        },
      });
      await afterSave(tx, project, current, file);
      return uploadResult(kind, task.id, file.id);
    },
  );
}

export async function downloadTaskFile(user, fileId) {
  requireRole(user, "member");
  const file = await getPrisma().taskFile.findUnique({
    where: { id: integerId(fileId, "文件") },
  });
  if (!file) throw fail(404, "文件不存在");
  return {
    url: await getS3SignedObjectUrl(file.storageKey, file.originalName),
  };
}
