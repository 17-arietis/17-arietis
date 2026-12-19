import { adminVideoDto, videoDto } from "../dto/videos.js";
import { randomUUID } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { requireRole } from "../../lib/roles.js";
import { taskVideoId } from "../../lib/workflow.js";
import { posterFields } from "./posters.js";
import { canEditVideo } from "./video-permissions.js";
import { presignGet, readUrlExpiresIn } from "../storage/s3.js";
import {
  objectInput,
  recordId,
  field,
  removedFields,
  httpsUrl,
  tagList,
} from "../validation.js";

export async function publishTaskVideo(tx, project, file) {
  const id = taskVideoId(file.taskId);
  await tx.video.upsert({
    where: { id },
    create: { id, title: project.title, objectKey: file.storageKey },
    update: { objectKey: file.storageKey },
  });
}

export async function listVideos(user) {
  requireRole(user, "user");
  const toDto = user.role === "admin" ? adminVideoDto : videoDto;
  return (
    await getPrisma().video.findMany({
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    })
  ).map(toDto);
}

export async function getVideoPage(user, id) {
  requireRole(user, "user");
  id = recordId(id);
  const row = await getPrisma().video.findUnique({
    where: { id },
    include: {
      series: {
        include: {
          videos: { orderBy: [{ publishedAt: "asc" }, { id: "asc" }] },
        },
      },
    },
  });
  if (!row) throw fail(404, "作品不存在");
  const canEdit = await canEditVideo(user, row);
  return {
    canEdit,
    video: { ...(canEdit ? adminVideoDto : videoDto)(row), ...(canEdit ? { canEditSource: user.role === "admin" } : {}) },
    series: row.series
      ? {
          id: row.series.id,
          name: row.series.name,
          description: row.series.description,
          category: row.series.category,
        }
      : null,
    // Only the current video needs private editing fields for administrators.
    episodes: (row.series?.videos || [row]).map(videoDto),
  };
}

export async function createVideo(user, body, posterTicket = null) {
  requireRole(user, "admin");
  objectInput(body);
  const seriesId = await resolveSeriesId(body);
  const data = videoFields(body);
  const cover = await posterFields(user, "video", body, posterTicket);
  const video = await getPrisma().video.create({
    data: { id: randomUUID(), ...data, ...cover, seriesId },
  });
  return adminVideoDto(video);
}

export async function updateVideo(user, id, body, posterTicket = null) {
  requireRole(user, "member");
  objectInput(body);
  id = recordId(id);
  const db = getPrisma(),
    existing = await db.video.findUnique({ where: { id } });
  if (!existing) {
    requireRole(user, "admin");
    throw fail(404, "作品不存在");
  }
  if (!(await canEditVideo(user, existing)))
    throw fail(403, "只能编辑自己负责压制的视频");
  if (
    user.role !== "admin" &&
    ["objectKey", "subtitleKey"].some(
      (key) => body[key] !== undefined && body[key] !== existing[key],
    )
  )
    throw fail(403, "视频文件请在压制任务中上传，字幕文件绑定由管理员设置");
  const seriesId = await resolveSeriesId(body, existing.seriesId);
  const data = videoFields(body, existing);
  const cover = await posterFields(user, "video", body, posterTicket, existing);
  const video = await db.video.update({
    where: { id },
    data: { ...data, ...cover, seriesId },
  });
  return adminVideoDto(video);
}

export async function playVideo(user, id) {
  requireRole(user, "user");
  id = recordId(id);
  const row = await getPrisma().video.findUnique({ where: { id } });
  if (!row) throw fail(404, "作品不存在");
  const video = row;
  if (!video.objectKey)
    throw fail(409, "此作品尚未配置 S3 视频文件，请由管理员绑定文件");
  const [url, subtitleUrl] = await Promise.all([
    presignGet(video.objectKey),
    video.subtitleKey ? presignGet(video.subtitleKey) : null,
  ]);
  return { url, subtitleUrl, expiresIn: readUrlExpiresIn };
}

async function resolveSeriesId(body, existing = null) {
  if (body.seriesId === undefined) return existing;
  if (body.seriesId === null || body.seriesId === "") return null;
  const id = field(body, "seriesId", 200);
  if (
    !(await getPrisma().series.findUnique({
      where: { id },
      select: { id: true },
    }))
  )
    throw fail(400, "所选系列不存在");
  return id;
}

function videoFields(body, existing = {}) {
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
    "externalUrl",
  ])
    if (body[key] !== undefined)
      video[key] = field(
        body,
        key,
        key === "externalUrl" ? 2000 : 500,
        key === "title",
      );
  if (!video.title) throw fail(400, "请填写标题");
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
    externalUrl: video.externalUrl || "",
    tags: video.tags || "[]",
    publishedAt: video.publishedAt || new Date(),
  };
}
