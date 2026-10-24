import { randomUUID } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { requireRole } from "../../lib/roles.js";
import { getS3SignedObjectUrl, playbackExpiresIn } from "../../lib/storage.js";
import {
  objectInput,
  recordId,
  field,
  removedFields,
  assetUrl,
  httpsUrl,
  tagList,
} from "../validation.js";

export function videoDto(row, user) {
  const result = {
    id: row.id,
    title: row.title,
    episode: row.episode,
    duration: row.duration,
    poster: row.poster,
    externalUrl: row.externalUrl,
    seriesId: row.seriesId,
    tags: JSON.parse(row.tags),
    publishedAt: row.publishedAt.toISOString(),
    hasLocalSource: Boolean(row.objectKey),
  };
  return user.role === "admin"
    ? { ...result, objectKey: row.objectKey, subtitleKey: row.subtitleKey }
    : result;
}

export async function listVideos(user) {
  requireRole(user, "user");
  return (
    await getPrisma().video.findMany({
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    })
  ).map((row) => videoDto(row, user));
}

export async function createVideo(user, body) {
  requireRole(user, "admin");
  objectInput(body);
  const seriesId = await resolveSeriesId(body);
  const video = await getPrisma().video.create({
    data: { id: randomUUID(), ...videoFields(body), seriesId },
  });
  return videoDto(video, user);
}

export async function updateVideo(user, id, body) {
  requireRole(user, "admin");
  objectInput(body);
  id = recordId(id);
  const db = getPrisma(),
    existing = await db.video.findUnique({ where: { id } });
  if (!existing) throw fail(404, "作品不存在");
  const seriesId = await resolveSeriesId(body, existing.seriesId);
  const video = await db.video.update({
    where: { id },
    data: { ...videoFields(body, existing), seriesId },
  });
  return videoDto(video, user);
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
    getS3SignedObjectUrl(video.objectKey),
    video.subtitleKey ? getS3SignedObjectUrl(video.subtitleKey) : null,
  ]);
  return { url, subtitleUrl, expiresIn: playbackExpiresIn };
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
