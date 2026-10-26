import { getPrisma } from "../db/client.js";
import { projectTransaction } from "./projects.js";
import { fail } from "../../lib/errors.js";
import { requireRole } from "../../lib/roles.js";
import { objectInput, integerId, milliseconds } from "../validation.js";
import {
  pipeline,
  hasRange,
  overlaps,
  previousStage,
  taskReadiness,
} from "../../lib/workflow.js";

function requireActive(project) {
  if (project.status !== "in_progress")
    throw fail(409, "项目当前未开放制作，请先恢复项目");
  if (!project.durationMs) throw fail(409, "请先由发布者填写视频总时长");
}

function taskRange(body, project, stage) {
  if (stage === "encoding") return { startMs: 0n, endMs: project.durationMs };
  const startMs = milliseconds(body.startMs, "开始时间"),
    endMs = milliseconds(body.endMs, "结束时间", 1);
  if (endMs <= startMs || endMs > project.durationMs)
    throw fail(400, "时间范围须满足 0 ≤ 开始时间 < 结束时间 ≤ 视频总时长");
  return { startMs, endMs };
}

function assertAvailable(tasks, candidate, exceptId, allowUnknown = false) {
  const peers = tasks.filter(
    (task) => task.stage === candidate.stage && task.id !== exceptId,
  );
  if (!allowUnknown && peers.some((task) => !hasRange(task)))
    throw fail(409, "该工序存在未设置时间段的历史任务，请管理员先调整");
  if (peers.some((task) => overlaps(task, candidate)))
    throw fail(409, "此工序的时间段已被认领，请选择其他范围");
}

function edgesFor(tasks, oldEdges) {
  const edges = [];
  for (const task of tasks) {
    const stage = previousStage(task.stage);
    if (!stage) continue;
    for (const upstream of tasks.filter((other) => other.stage === stage)) {
      const legacyEdge =
        (!hasRange(task) || !hasRange(upstream)) &&
        oldEdges.some(
          (edge) =>
            edge.taskId === task.id && edge.dependsOnTaskId === upstream.id,
        );
      if (overlaps(task, upstream) || legacyEdge)
        edges.push({ taskId: task.id, dependsOnTaskId: upstream.id });
    }
  }
  return edges;
}

async function synchronizeDependencies(db, projectId) {
  const tasks = await db.task.findMany({ where: { projectId } });
  const oldEdges = await db.taskDependency.findMany({
    where: { task: { projectId } },
  });
  const edges = edgesFor(tasks, oldEdges);
  await db.taskDependency.deleteMany({ where: { task: { projectId } } });
  if (edges.length) await db.taskDependency.createMany({ data: edges });
}

function assertStartedTasksValid(tasks, durationMs) {
  for (const task of tasks) {
    // Unknown ranges are historical records, not evidence of workflow coverage.
    if (task.status === "pending" || !hasRange(task)) continue;
    if (!taskReadiness(task, tasks, durationMs).ready)
      throw fail(
        409,
        "调整会影响已开始或已完成的任务，请管理员先将相关任务退回待开始",
      );
  }
}

export async function joinProject(user, projectId, body) {
  requireRole(user, "member");
  objectInput(body);
  if (
    Object.keys(body).some(
      (key) => !["projectId", "stage", "startMs", "endMs"].includes(key),
    )
  )
    throw fail(400, "参与项目只能提交工序及时间范围");
  if (!pipeline.some(([stage]) => stage === body.stage))
    throw fail(400, "工序无效");
  return projectTransaction(user, projectId, async (db, project, actor) => {
    requireActive(project);
    const range = taskRange(body, project, body.stage);
    const match = project.tasks.find(
      (task) =>
        task.stage === body.stage &&
        task.startMs === range.startMs &&
        task.endMs === range.endMs,
    );
    if (match?.userId === actor.id)
      return { id: match.id, projectId: project.id };
    if (match && (match.userId || match.status !== "pending"))
      throw fail(409, "此任务已被认领或已开始");
    assertAvailable(project.tasks, { ...range, stage: body.stage }, match?.id);
    const task = match
      ? await db.task.update({
          where: { id: match.id },
          data: { userId: actor.id },
        })
      : await db.task.create({
          data: {
            projectId: project.id,
            stage: body.stage,
            userId: actor.id,
            ...range,
          },
        });
    await synchronizeDependencies(db, project.id);
    return { id: task.id, projectId: project.id };
  });
}

async function mutateTask(user, value, operation) {
  requireRole(user, "member");
  const id = integerId(value, "任务");
  const reference = await getPrisma().task.findUnique({
    where: { id },
    select: { projectId: true },
  });
  if (!reference) throw fail(404, "任务不存在");
  return projectTransaction(
    user,
    reference.projectId,
    async (db, project, actor) => {
      requireActive(project);
      const task = project.tasks.find((item) => item.id === id);
      if (!task) throw fail(404, "任务不存在");
      if (actor.role !== "admin" && task.userId !== actor.id)
        throw fail(403, "只能操作自己负责的任务");
      await operation(db, project, task, actor);
      return { id, projectId: project.id };
    },
  );
}

export async function updateTask(user, value, body) {
  requireRole(user, "member");
  objectInput(body);
  if (
    Object.keys(body).some(
      (key) => !["taskId", "startMs", "endMs", "userId"].includes(key),
    )
  )
    throw fail(400, "任务只能调整时间范围及负责人");
  return mutateTask(user, value, async (db, project, task, actor) => {
    if (actor.role !== "admin" && Object.hasOwn(body, "userId"))
      throw fail(403, "只有管理员可以重新分配任务");
    const range =
      body.startMs === undefined && body.endMs === undefined
        ? { startMs: task.startMs, endMs: task.endMs }
        : taskRange(body, project, task.stage);
    if (!hasRange(range)) throw fail(400, "请填写完整的任务时间范围");
    const rangeChanged =
      range.startMs !== task.startMs || range.endMs !== task.endMs;
    if ((actor.role !== "admin" || rangeChanged) && task.status !== "pending")
      throw fail(409, "请先将任务退回待开始，再调整时间范围");
    let userId = task.userId;
    if (Object.hasOwn(body, "userId")) {
      userId = body.userId;
      if (userId !== null) {
        if (typeof userId !== "string") throw fail(400, "负责人无效");
        const member = await db.user.findUnique({
          where: { id: userId },
          select: { role: true },
        });
        if (!member || !["member", "admin"].includes(member.role))
          throw fail(400, "负责人必须是字幕组成员");
      } else if (task.status !== "pending")
        throw fail(409, "只有待开始任务可以取消负责人");
    }
    const candidate = { ...task, ...range, userId };
    assertAvailable(project.tasks, candidate, task.id, actor.role === "admin");
    if (rangeChanged)
      assertStartedTasksValid(
        project.tasks.map((item) => (item.id === task.id ? candidate : item)),
        project.durationMs,
      );
    await db.task.update({
      where: { id: task.id },
      data: { ...range, userId },
    });
    await synchronizeDependencies(db, project.id);
  });
}

export async function changeTaskStatus(user, value, body) {
  requireRole(user, "member");
  objectInput(body);
  if (
    Object.keys(body).some(
      (key) => !["taskId", "status", "cascade"].includes(key),
    )
  )
    throw fail(400, "任务状态参数无效");
  if (!["pending", "in_progress", "done"].includes(body.status))
    throw fail(400, "任务状态无效");
  if (body.cascade !== undefined && typeof body.cascade !== "boolean")
    throw fail(400, "关联任务处理参数无效");
  return mutateTask(user, value, async (db, project, task, actor) => {
    if (body.status === "pending") {
      if (actor.role !== "admin")
        throw fail(403, "只有管理员可以将任务退回待开始");
      const oldEdges = await db.taskDependency.findMany({
        where: { task: { projectId: project.id } },
      });
      const edges = edgesFor(project.tasks, oldEdges);
      const affected = new Set([task.id]);
      // Fixed stage order bounds traversal and prevents cycles.
      for (let i = 0; i < pipeline.length; i++)
        for (const edge of edges)
          if (affected.has(edge.dependsOnTaskId)) affected.add(edge.taskId);
      const started = project.tasks.filter(
        (item) =>
          item.id !== task.id &&
          affected.has(item.id) &&
          item.status !== "pending",
      );
      if (started.length && !body.cascade)
        throw fail(409, "后序任务已经开始，请选择同时退回受影响的后序任务");
      await db.task.updateMany({
        where: { id: { in: [...affected] } },
        data: { status: "pending" },
      });
      return;
    }
    if (task.status === body.status) return;
    if (
      (body.status === "in_progress" && task.status !== "pending") ||
      (body.status === "done" &&
        !["in_progress", "submitted"].includes(task.status))
    )
      throw fail(409, "任务状态已变化，请刷新后重试");
    const assignee = task.userId
      ? await db.user.findUnique({
          where: { id: task.userId },
          select: { role: true },
        })
      : null;
    if (!assignee || !["member", "admin"].includes(assignee.role))
      throw fail(409, "负责人已不是字幕组成员，请管理员重新分配任务");
    const readiness = taskReadiness(task, project.tasks, project.durationMs);
    if (!readiness.ready) throw fail(409, readiness.reasons.join("；"));
    await db.task.update({
      where: { id: task.id },
      data: { status: body.status },
    });
  });
}
