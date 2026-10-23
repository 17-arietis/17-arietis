import { getPrisma } from "./db.js";
import { cleanUser, fail, requireRole } from "./auth.js";
export { getObjectUrl } from "./storage.js";

export function field(body, name, max = 200, required = true) {
  const value = body?.[name];
  if (value == null && !required) return "";
  if (
    typeof value !== "string" ||
    (required && !value.trim()) ||
    value.length > max
  )
    throw fail(400, `${name} 格式不正确`);
  return value.trim();
}
function removedFields(body, names) {
  for (const name of names)
    if (Object.hasOwn(body, name)) throw fail(400, `字段 ${name} 已移除`);
}
export function emailField(body) {
  const email = field(body, "email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw fail(400, "请输入有效邮箱");
  return email;
}
export function videoDto(row, user) {
  const { objectKey, subtitleKey, ...video } = row;
  const result = {
    ...video,
    tags: JSON.parse(video.tags),
    publishedAt: video.publishedAt.toISOString(),
    hasLocalSource: Boolean(objectKey),
  };
  return user.role === "admin" ? { ...result, objectKey, subtitleKey } : result;
}
export async function listVideos(user) {
  requireRole(user, "user");
  return (
    await getPrisma().video.findMany({
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    })
  ).map((row) => videoDto(row, user));
}
export const seriesInclude = { videos: { select: { publishedAt: true } } };
export function seriesDto(row) {
  const { videos, ...series } = row;
  return {
    ...series,
    tags: JSON.parse(series.tags),
    episodeCount: videos?.length || 0,
    latestPublishedAt:
      videos?.reduce((latest, video) => {
        const date = video.publishedAt.toISOString();
        return date > latest ? date : latest;
      }, "") || "",
  };
}
export async function listSeries(user) {
  requireRole(user, "user");
  return (
    await getPrisma().series.findMany({
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }, { id: "asc" }],
      include: seriesInclude,
    })
  ).map(seriesDto);
}
const pipeline = [
  ["translation", "翻译"],
  ["timing", "时轴"],
  ["proofreading", "校对"],
  ["encoding", "压制"],
];
export const projectInclude = {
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
export function projectDto(row) {
  const { tasks, ...project } = row;
  const count = tasks?.length || 0,
    done = tasks?.filter((task) => task.status === "done").length || 0;
  const members = [
    ...new Map(
      (tasks || [])
        .filter((task) => task.assignee)
        .map((task) => [task.userId, task.assignee]),
    ).values(),
  ];
  return {
    ...project,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    taskCount: count,
    doneTaskCount: done,
    progress: count ? Math.round((done / count) * 100) : 0,
    members,
    stages: pipeline.map(([stage, name]) => {
      const group = (tasks || []).filter((task) => task.stage === stage);
      const complete = group.filter((task) => task.status === "done").length;
      return {
        stage,
        name,
        count: group.length,
        done: complete,
        progress: group.length
          ? Math.round((complete / group.length) * 100)
          : 0,
      };
    }),
  };
}
export async function listProjects(user) {
  requireRole(user, "member");
  return (
    await getPrisma().project.findMany({
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      include: projectInclude,
    })
  ).map(projectDto);
}
export async function listUsers(user) {
  requireRole(user, "admin");
  return (
    await getPrisma().user.findMany({
      select: { id: true, email: true, name: true, role: true },
    })
  ).map(cleanUser);
}
function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
function assetUrl(value) {
  if (
    !value ||
    /^\/(?:posters|assets|covers)\/[\w/-]+\.(svg|png|jpe?g|webp|avif)$/.test(
      value,
    )
  )
    return;
  if (!httpsUrl(value)) throw fail(400, "封面须为 HTTPS 地址或站内图片路径");
}
function tagList(value) {
  if (
    !Array.isArray(value) ||
    value.length > 20 ||
    value.some(
      (tag) => typeof tag !== "string" || !tag.trim() || tag.length > 40,
    )
  )
    throw fail(400, "标签须为不超过 20 个短文本");
  return [...new Set(value.map((tag) => tag.trim()))];
}
export function seriesFields(body, existing = {}) {
  removedFields(body, ["subtitle", "cadence", "featured", "status"]);
  const series = { ...existing };
  for (const key of ["name", "description", "poster", "category"])
    if (body[key] !== undefined)
      series[key] = field(
        body,
        key,
        key === "description" ? 3000 : key === "poster" ? 2000 : 200,
        key === "name",
      );
  if (!series.name) throw fail(400, "请填写系列名称");
  assetUrl(series.poster);
  if (body.sortOrder !== undefined) {
    if (!Number.isInteger(body.sortOrder) || Math.abs(body.sortOrder) > 100000)
      throw fail(400, "排序值须为 -100000 至 100000 的整数");
    series.sortOrder = body.sortOrder;
  }
  if (body.tags !== undefined) series.tags = JSON.stringify(tagList(body.tags));
  const now = new Date().toISOString();
  return {
    name: series.name,
    description: series.description || "",
    poster: series.poster || "",
    category: series.category || "",
    sortOrder: series.sortOrder ?? 0,
    tags: series.tags || "[]",
    createdAt: series.createdAt || now,
    updatedAt: now,
  };
}
export function videoFields(body, existing = {}) {
  removedFields(body, [
    "subtitle",
    "description",
    "category",
    "year",
    "payload",
  ]);
  const video = { ...existing };
  for (const key of [
    "title",
    "episode",
    "duration",
    "objectKey",
    "subtitleKey",
    "poster",
    "externalUrl",
  ])
    if (body[key] !== undefined)
      video[key] = field(
        body,
        key,
        ["poster", "externalUrl"].includes(key) ? 2000 : 500,
        key === "title",
      );
  if (!video.title) throw fail(400, "请填写标题");
  assetUrl(video.poster);
  if (video.externalUrl && !httpsUrl(video.externalUrl))
    throw fail(400, "外部观看地址须为有效 HTTPS 地址");
  if (body.tags !== undefined) video.tags = JSON.stringify(tagList(body.tags));
  if (body.publishedAt !== undefined) {
    const date = field(body, "publishedAt", 40);
    if (
      !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date.slice(0, 10)
    )
      throw fail(400, "发布日期无效");
    video.publishedAt = new Date(date);
  }
  return {
    title: video.title,
    episode: video.episode || "",
    duration: video.duration || "",
    objectKey: video.objectKey || "",
    subtitleKey: video.subtitleKey || "",
    poster: video.poster || "",
    externalUrl: video.externalUrl || "",
    tags: video.tags || "[]",
    publishedAt: video.publishedAt || new Date(),
  };
}
export function projectFields(body, existing = {}) {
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
export function projectId(value) {
  if (!/^[1-9]\d*$/.test(String(value))) throw fail(400, "项目 ID 无效");
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id > 2147483647)
    throw fail(400, "项目 ID 无效");
  return id;
}
