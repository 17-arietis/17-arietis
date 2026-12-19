import { randomUUID } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { projectTransaction } from "./projects.js";
import { publishTaskVideo } from "./videos.js";
import { verifyTaskText, verifyTaskVideo } from "./task-file-content.js";
import { requireRole } from "../../lib/roles.js";
import { fail } from "../../lib/errors.js";
import { taskVideoId } from "../../lib/workflow.js";
import { integerId } from "../validation.js";
import { validateTaskFile } from "../../lib/files/rules.js";
import { presignGet } from "../storage/s3.js";
import { createUpload, readUploadTicket, verifyUpload } from "../storage/uploads.js";

const strategies = {
  text: { verify: verifyTaskText },
  video: {
    verify: verifyTaskVideo,
    afterSave: publishTaskVideo,
    result: (taskId) => ({ videoId: taskVideoId(taskId) }),
  },
};

function assertUpload(user, task, project = task?.project) {
  if (!task) throw fail(404, "任务不存在");
  if (user.role !== "admin" && task.userId !== user.id)
    throw fail(403, "只能上传自己负责的任务成果");
  if (project.status !== "in_progress") throw fail(409, "项目当前未开放制作");
}

async function loadTask(user, taskId) {
  requireRole(user, "member");
  const task = await getPrisma().task.findUnique({
    where: { id: integerId(taskId, "任务") },
    include: { project: true },
  });
  assertUpload(user, task);
  return task;
}

export async function prepareTaskUpload(user, taskId, input) {
  const task = await loadTask(user, taskId);
  const { name, size } = input ?? {};
  const { extension, contentType } = validateTaskFile(task.stage, name, size);
  return createUpload(user, {
    kind: "task",
    taskId: task.id,
    stage: task.stage,
    key: `task-files/${task.id}/${randomUUID()}${extension}`,
    name,
    size,
    contentType,
  });
}

export async function completeTaskUpload(user, ticket) {
  const data = readUploadTicket(user, ticket, "task");
  const task = await loadTask(user, data.taskId);
  if (task.stage !== data.stage) throw fail(400, "上传凭据与任务工序不符");
  const { kind, extension, contentType } = validateTaskFile(task.stage, data.name, data.size);
  if (contentType !== data.contentType) throw fail(400, "文件类型已变化，请重新上传");
  const strategy = strategies[kind];
  const result = (file) => ({
    ok: true, fileId: file.id, ...strategy.result?.(task.id),
  });

  // Retrying a completed upload must not read S3 or republish an older version.
  const existing = await getPrisma().taskFile.findFirst({
    where: { taskId: task.id, storageKey: data.key },
    select: { id: true },
  });
  if (existing) return result(existing);

  await verifyUpload(data);
  await strategy.verify(data, extension);
  return projectTransaction(user, task.projectId, async (tx, project, actor) => {
    const current = project.tasks.find((item) => item.id === task.id);
    assertUpload(actor, current, project);
    if (current.stage !== data.stage) throw fail(409, "任务工序已变化，请重新上传");

    // projectTransaction loads the versions newest first under the project lock.
    const saved = current.files.find((file) => file.storageKey === data.key);
    if (saved) return result(saved);
    const file = await tx.taskFile.create({
      data: {
        taskId: current.id,
        uploadedBy: actor.id,
        version: (current.files[0]?.version ?? 0) + 1,
        originalName: data.name,
        storageKey: data.key,
        sizeBytes: BigInt(data.size),
        mimeType: contentType,
      },
    });
    await strategy.afterSave?.(tx, project, file);
    return result(file);
  });
}

export async function downloadTaskFile(user, fileId) {
  requireRole(user, "member");
  const file = await getPrisma().taskFile.findUnique({
    where: { id: integerId(fileId, "文件") },
  });
  if (!file) throw fail(404, "文件不存在");
  return {
    url: await presignGet(file.storageKey, { filename: file.originalName }),
  };
}
