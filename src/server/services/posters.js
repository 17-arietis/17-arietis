import { fail } from "../../lib/errors.js";
import { posterExtensions, posterFileError } from "../../lib/files/rules.js";
import { randomBytes } from "node:crypto";
import { requireRole } from "../../lib/roles.js";
import { getPrisma } from "../db/client.js";
import { canEditVideo } from "./video-permissions.js";
import { presignGet, readObject } from "../storage/s3.js";
import { createUpload, readUploadTicket, verifyUpload } from "../storage/uploads.js";
import { assetUrl, field, recordId } from "../validation.js";

const matchesImage = {
  jpg: (bytes) => bytes.toString("hex", 0, 3) === "ffd8ff",
  png: (bytes) => bytes.toString("hex", 0, 8) === "89504e470d0a1a0a",
  webp: (bytes) =>
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP",
  gif: (bytes) => ["GIF87a", "GIF89a"].includes(bytes.toString("latin1", 0, 6)),
};

function posterStorageKey(filename) {
  const match = /^([a-f0-9]{64})\.([a-z]+)$/.exec(filename);
  if (!match || !Object.values(posterExtensions).includes(match[2]))
    throw fail(404, "封面不存在");
  return `covers/${filename}`;
}

export async function getPosterUrl(user, filename) {
  requireRole(user, "user");
  return presignGet(posterStorageKey(filename));
}

export async function preparePosterUpload(user, target, input) {
  requireRole(user, "member");
  if (!["series", "video"].includes(target?.resource))
    throw fail(400, "封面所属资源无效");
  const resourceId = target.id == null ? null : recordId(target.id);
  if (target.resource === "series" || resourceId === null)
    requireRole(user, "admin");
  if (resourceId !== null) {
    const row = await getPrisma()[target.resource].findUnique({
      where: { id: resourceId },
    });
    if (!row) throw fail(404, "资源不存在");
    if (target.resource === "video" && !(await canEditVideo(user, row)))
      throw fail(403, "只能编辑自己负责压制的视频");
  }
  const error = posterFileError(input || {});
  if (error) throw fail(400, error);
  const key = posterStorageKey(
    randomBytes(32).toString("hex") + "." + posterExtensions[input.type],
  );
  return createUpload(user, {
    kind: "poster",
    resource: target.resource,
    resourceId,
    key,
    size: input.size,
    contentType: input.type,
  });
}

// A missing field preserves the old cover. An empty field removes it. Only
// a verified upload can bind a new private cover to a resource.
export async function posterFields(user, resource, body, ticket, existing) {
  if (ticket == null) {
    if (body.poster === undefined || body.poster === existing?.poster) return {};
    const poster = field(body, "poster", 2000, false);
    if (poster) {
      requireRole(user, "admin");
      assetUrl(poster);
    }
    return { poster };
  }
  if (body.poster !== undefined && body.poster !== "")
    throw fail(400, "请仅提交一张封面");
  const data = readUploadTicket(user, ticket, "poster");
  if (data.resource !== resource || data.resourceId !== (existing?.id ?? null))
    throw fail(400, "封面上传凭据与资源不符");
  await verifyUpload(data);
  const bytes = await readObject(data.key, { maxBytes: 12, prefix: true });
  if (!matchesImage[posterExtensions[data.contentType]]?.(bytes))
    throw fail(400, "封面内容与图片格式不符");
  return { poster: "/" + data.key };
}
