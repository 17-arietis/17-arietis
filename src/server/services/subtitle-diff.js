import { getPrisma } from "../db/client.js";
import { requireRole } from "../../lib/roles.js";
import { fail } from "../../lib/errors.js";
import { integerId } from "../validation.js";
import { hasRange, overlaps } from "../../lib/workflow.js";
import { compareAss, parseAss } from "../../lib/ass-diff.js";
import { readTaskSubtitle } from "../storage.js";

async function context(user, taskId) {
  requireRole(user, "member");
  const db = getPrisma();
  const task = await db.task.findUnique({
    where: { id: integerId(taskId, "任务") },
  });
  if (!task) throw fail(404, "任务不存在");
  if (task.stage !== "proofreading") throw fail(400, "仅校对任务支持字幕差异");
  if (!hasRange(task)) throw fail(400, "请先设置校对任务的时间范围");
  const tasks = await db.task.findMany({
    where: {
      projectId: task.projectId,
      OR: [{ id: task.id }, { stage: "timing" }],
    },
    include: {
      files: { orderBy: { version: "desc" } },
      assignee: { select: { name: true } },
    },
    orderBy: [{ startMs: "asc" }, { id: "asc" }],
  });
  const candidates = tasks
    .filter((t) => t.id === task.id || overlaps(task, t))
    .flatMap((t) =>
      t.files
        .filter((f) => /\.ass$/i.test(f.originalName))
        .map((file) => ({ file, task: t })),
    );
  return { task, candidates };
}

export async function subtitleDiffOptions(user, taskId) {
  const { task, candidates } = await context(user, taskId);
  return {
    files: candidates.map(({ file, task: source }) => ({
      id: file.id,
      name: file.originalName,
      version: file.version,
      stage: source.stage,
      taskId: source.id,
      assignee: source.assignee?.name || "未分配",
      startMs: Number(source.startMs),
      endMs: Number(source.endMs),
    })),
    taskId: task.id,
  };
}

export async function subtitleDiff(user, taskId, beforeId, afterId) {
  const { task, candidates } = await context(user, taskId);
  const before = candidates.find(
    (c) => c.file.id === integerId(beforeId, "原版本"),
  );
  const after = candidates.find(
    (c) => c.file.id === integerId(afterId, "新版本") && c.task.id === task.id,
  );
  if (!before || !after)
    throw fail(403, "只能比较当前校对任务及对应前序时轴的 ASS 成果");
  if (before.file.id === after.file.id) throw fail(400, "请选择两个不同版本");
  const range = {
    startMs: Math.max(Number(task.startMs), Number(before.task.startMs)),
    endMs: Math.min(Number(task.endMs), Number(before.task.endMs)),
  };
  const texts = await Promise.all([
    readTaskSubtitle(before.file.storageKey),
    readTaskSubtitle(after.file.storageKey),
  ]);
  const parsed = texts.map(parseAss);
  // Align before clipping so a timing adjustment across a task boundary remains a timing change.
  const margin = (e) =>
    e.startMs < range.endMs + 5000 &&
    e.endMs > Math.max(0, range.startMs - 5000);
  const result = compareAss(
    ...parsed.map((p) => ({ ...p, events: p.events.filter(margin) })),
  );
  result.rows = result.rows.filter((r) =>
    [r.before, r.after].some(
      (e) => e && e.startMs < range.endMs && e.endMs > range.startMs,
    ),
  );
  result.counts = Object.fromEntries(
    Object.keys(result.counts).map((kind) => [
      kind,
      result.rows.filter((r) => r.kind === kind).length,
    ]),
  );
  return {
    ...result,
    range,
    partial:
      range.startMs !== Number(task.startMs) ||
      range.endMs !== Number(task.endMs),
  };
}
