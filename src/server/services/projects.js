import { projectDto } from "../dto/projects.js";
import { taskDto } from "../dto/tasks.js";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { hasRole, requireRole } from "../../lib/roles.js";
import { projectStatusNames, projectWorkComplete } from "../../lib/workflow.js";
import {
  objectInput,
  field,
  removedFields,
  integerId,
  milliseconds,
} from "../validation.js";

const projectInclude = {
  creator: { select: { id: true, name: true } },
  tasks: {
    orderBy: [{ startMs: "asc" }, { id: "asc" }],
    include: {
      assignee: { select: { id: true, name: true, role: true } },
      files: { orderBy: { version: "desc" } },
    },
  },
};

export function canEditProject(user, project) {
  return (
    hasRole(user, "member") &&
    (user.role === "admin" || project.createdBy === user.id)
  );
}

function describeProject(project, user) {
  return projectDto(project, user, { canEdit: canEditProject(user, project) });
}

export async function listProjects(
  user,
  { scope = "all", status = "", page, pageSize = 12 } = {},
) {
  requireRole(user, "member");
  if (!["all", "participating", "published"].includes(scope))
    throw fail(400, "项目筛选无效");
  if (status && !Object.hasOwn(projectStatusNames, status))
    throw fail(400, "项目状态无效");
  if (
    page !== undefined &&
    (!Number.isInteger(page) || page < 1 || page > 100000)
  )
    throw fail(400, "页码无效");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50)
    throw fail(400, "每页数量无效");
  const where = {
    ...(scope === "participating"
      ? { tasks: { some: { userId: user.id } } }
      : {}),
    ...(scope === "published" ? { createdBy: user.id } : {}),
    ...(status ? { status } : {}),
  };
  // Preserve the existing API's array response; pagination is used by the page.
  const rows = await getPrisma().project.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    include: projectInclude,
    ...(page === undefined
      ? {}
      : { skip: (page - 1) * pageSize, take: pageSize + 1 }),
  });
  return rows.map((row) => describeProject(row, user));
}

export async function getProject(user, value) {
  requireRole(user, "member");
  const row = await getPrisma().project.findUnique({
    where: { id: integerId(value, "项目") },
    include: projectInclude,
  });
  if (!row) throw fail(404, "项目不存在");
  const assignableMembers =
    user.role === "admin"
      ? await getPrisma().user.findMany({
          where: { role: { in: ["member", "admin"] } },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [];
  return {
    ...describeProject(row, user),
    tasks: row.tasks.map((task) => taskDto(task, row.tasks, row, user)),
    canManageTasks: user.role === "admin",
    assignableMembers,
  };
}

export async function projectPreview(user) {
  if (!hasRole(user, "member")) return [];
  return (
    await getPrisma().project.findMany({
      where: { status: "in_progress" },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 2,
      include: projectInclude,
    })
  ).map((row) => describeProject(row, user));
}

async function currentMember(db, user) {
  const current = await db.user.findUnique({
    where: { id: user.id },
    select: { id: true, role: true },
  });
  requireRole(current, "member");
  return current;
}

// The first statement is a write: competing SQLite/libSQL project mutations
// serialize before reading assignments and rebuilding the graph.
export async function projectTransaction(user, value, operation) {
  requireRole(user, "member");
  const id = integerId(value, "项目");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await getPrisma().$transaction(
        async (db) => {
          const lock = await db.project.updateMany({
            where: { id },
            data: { updatedAt: new Date() },
          });
          if (!lock.count) throw fail(404, "项目不存在");
          const actor = await currentMember(db, user);
          const project = await db.project.findUnique({
            where: { id },
            include: projectInclude,
          });
          return operation(db, project, actor);
        },
        { maxWait: 5000, timeout: 15000 },
      );
    } catch (error) {
      if (error.status) throw error;
      if (/task_range_conflict/.test(error.message))
        throw fail(409, "此工序的时间段已被认领，请刷新后重新选择");
      if (
        /task_range_out_of_bounds|project_duration_conflict/.test(error.message)
      )
        throw fail(409, "时间范围与视频总时长不符");
      const busy =
        ["P2034", "P1008", "P2028"].includes(error.code) ||
        /SQLITE_BUSY|SQLITE_LOCKED|database is locked|write conflict/i.test(
          error.message,
        );
      if (!busy) throw error;
      if (attempt === 2)
        throw Object.assign(fail(409, "项目正在被其他成员更新，请刷新后重试"), {
          cause: error,
        });
      // Only retry rolled-back database transactions, never a business conflict.
      await new Promise((resolve) =>
        setTimeout(resolve, 50 * (attempt + 1) + Math.random() * 50),
      );
    }
  }
}

export async function createProject(user, body) {
  requireRole(user, "member");
  objectInput(body);
  const data = projectFields(body);
  if (!data.durationMs) throw fail(400, "请填写视频总时长");
  if (data.status === "completed")
    throw fail(400, "新项目不能直接标记为已完成");
  return getPrisma().$transaction(async (db) => {
    const actor = await currentMember(db, user);
    const row = await db.project.create({
      data: { ...data, createdBy: actor.id },
      include: projectInclude,
    });
    return describeProject(row, actor);
  });
}

export async function updateProject(user, value, body) {
  requireRole(user, "member");
  objectInput(body);
  return projectTransaction(user, value, async (db, existing, actor) => {
    if (!canEditProject(actor, existing))
      throw fail(403, "只有项目发布者或管理员可以编辑项目");
    const data = projectFields(body, existing);
    if (
      data.durationMs !== existing.durationMs &&
      existing.tasks.some(
        (task) =>
          task.startMs != null &&
          ((task.stage !== "encoding" && task.endMs > data.durationMs) ||
            (task.stage === "encoding" &&
              task.status !== "pending" &&
              (task.startMs !== 0n || task.endMs !== data.durationMs))),
      )
    )
      throw fail(
        409,
        "现有任务与新时长不符，请管理员先退回并调整相关任务；待开始的压制范围会自动同步",
      );
    if (
      data.status === "completed" &&
      !projectWorkComplete(existing.tasks, data.durationMs)
    )
      throw fail(409, "四道工序必须覆盖整集且全部完成，才能完成项目");
    const row = await db.project.update({
      where: { id: existing.id },
      data,
      include: projectInclude,
    });
    return describeProject(row, actor);
  });
}

function projectFields(body, existing = {}) {
  removedFields(body, ["payload", "episode", "progress", "members", "stages"]);
  const title =
    body.title === undefined ? existing.title : field(body, "title", 255);
  if (!title) throw fail(400, "请填写项目名称");
  const status =
    body.status === undefined
      ? existing.status || "in_progress"
      : field(body, "status", 30);
  if (!Object.hasOwn(projectStatusNames, status))
    throw fail(400, "项目状态无效");
  return {
    title,
    description:
      body.description === undefined
        ? (existing.description ?? null)
        : body.description === null
          ? null
          : field(body, "description", 10000, false),
    durationMs:
      body.durationMs === undefined
        ? (existing.durationMs ?? null)
        : milliseconds(body.durationMs, "视频总时长", 1),
    status,
  };
}
