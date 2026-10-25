import { projectDto } from "../dto/projects.js";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { hasRole, requireRole } from "../../lib/roles.js";
import { objectInput, field, removedFields } from "../validation.js";

const projectInclude = {
  creator: { select: { id: true, name: true } },
  tasks: {
    select: {
      id: true,
      stage: true,
      status: true,
      userId: true,
      assignee: { select: { id: true, name: true } },
    },
  },
};

export async function listProjects(user) {
  requireRole(user, "member");
  return (
    await getPrisma().project.findMany({
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      include: projectInclude,
    })
  ).map(projectDto);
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
  ).map(projectDto);
}

export async function createProject(user, body) {
  requireRole(user, "member");
  objectInput(body);
  const project = await getPrisma().project.create({
    data: { ...projectFields(body), createdBy: user.id },
    include: projectInclude,
  });
  return projectDto(project);
}

export async function updateProject(user, value, body) {
  requireRole(user, "member");
  objectInput(body);
  const db = getPrisma(),
    id = projectId(value),
    existing = await db.project.findUnique({ where: { id } });
  if (!existing) throw fail(404, "项目不存在");
  const project = await db.project.update({
    where: { id },
    data: projectFields(body, existing),
    include: projectInclude,
  });
  return projectDto(project);
}

function projectFields(body, existing = {}) {
  removedFields(body, ["payload", "episode", "progress", "members", "stages"]);
  const project = { ...existing };
  if (body.title !== undefined) project.title = field(body, "title", 255);
  if (!project.title) throw fail(400, "请填写项目名称");
  if (body.description !== undefined)
    project.description =
      body.description === null
        ? null
        : field(body, "description", 10000, false);
  if (body.status !== undefined) project.status = field(body, "status", 30);
  return {
    title: project.title,
    description: project.description ?? null,
    status: project.status || "in_progress",
  };
}
function projectId(value) {
  if (!/^[1-9]\d*$/.test(String(value))) throw fail(400, "项目 ID 无效");
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id > 2147483647)
    throw fail(400, "项目 ID 无效");
  return id;
}
