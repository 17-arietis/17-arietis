import { randomUUID } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { requireRole } from "../../lib/roles.js";
import {
  objectInput,
  recordId,
  field,
  removedFields,
  assetUrl,
  tagList,
} from "../validation.js";

export function seriesDto(row) {
  const { videos } = row;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    poster: row.poster,
    category: row.category,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags: JSON.parse(row.tags),
    episodeCount: videos?.length || 0,
    latestPublishedAt:
      videos?.reduce((latest, video) => {
        const date = video.publishedAt.toISOString();
        return date > latest ? date : latest;
      }, "") || "",
  };
}

const seriesInclude = { videos: { select: { publishedAt: true } } };

export async function listSeries(user) {
  requireRole(user, "user");
  return (
    await getPrisma().series.findMany({
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }, { id: "asc" }],
      include: seriesInclude,
    })
  ).map(seriesDto);
}

export async function createSeries(user, body) {
  requireRole(user, "admin");
  objectInput(body);
  const record = await getPrisma().series.create({
    data: { id: randomUUID(), ...seriesFields(body) },
    include: seriesInclude,
  });
  return seriesDto(record);
}

export async function updateSeries(user, id, body) {
  requireRole(user, "admin");
  objectInput(body);
  id = recordId(id);
  const db = getPrisma();
  const existing = await db.series.findUnique({ where: { id } });
  if (!existing) throw fail(404, "系列不存在");
  const record = await db.series.update({
    where: { id },
    data: seriesFields(body, existing),
    include: seriesInclude,
  });
  return seriesDto(record);
}

function seriesFields(body, existing = {}) {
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