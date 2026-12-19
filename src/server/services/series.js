import { seriesDto } from "../dto/series.js";
import { randomUUID } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { requireRole } from "../../lib/roles.js";
import { posterFields } from "./posters.js";
import {
  objectInput,
  recordId,
  field,
  removedFields,
  tagList,
} from "../validation.js";

const seriesInclude = { videos: { select: { publishedAt: true } } };

export async function listSeries(user, { raiseOnPermissions = true } = {}) {
  if (!requireRole(user, "user", { raiseOnPermissions })) return [];
  return (
    await getPrisma().series.findMany({
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }, { id: "asc" }],
      include: seriesInclude,
    })
  ).map(seriesDto);
}

export async function createSeries(user, body, posterTicket = null) {
  requireRole(user, "admin");
  objectInput(body);
  const data = seriesFields(body);
  const cover = await posterFields(user, "series", body, posterTicket);
  const record = await getPrisma().series.create({
    data: { id: randomUUID(), ...data, ...cover },
    include: seriesInclude,
  });
  return seriesDto(record);
}

export async function updateSeries(user, id, body, posterTicket = null) {
  requireRole(user, "admin");
  objectInput(body);
  id = recordId(id);
  const db = getPrisma();
  const existing = await db.series.findUnique({ where: { id } });
  if (!existing) throw fail(404, "系列不存在");
  const data = seriesFields(body, existing);
  const cover = await posterFields(user, "series", body, posterTicket, existing);
  const record = await db.series.update({
    where: { id },
    data: { ...data, ...cover },
    include: seriesInclude,
  });
  return seriesDto(record);
}

function seriesFields(body, existing = {}) {
  removedFields(body, ["subtitle", "cadence", "featured", "status"]);
  const series = { ...existing };
  for (const key of ["name", "description", "category"])
    if (body[key] !== undefined)
      series[key] = field(
        body,
        key,
        key === "description" ? 3000 : 200,
        key === "name",
      );
  if (!series.name) throw fail(400, "请填写系列名称");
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
    category: series.category || "",
    sortOrder: series.sortOrder ?? 0,
    tags: series.tags || "[]",
    createdAt: series.createdAt || now,
    updatedAt: now,
  };
}
