import { createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "../../lib/errors.js";
import { requireRole } from "../../lib/roles.js";
import { s3StorageConfig, presignPut, headObject } from "./s3.js";

const uploadExpiresIn = 3_600;

function signature(payload) {
  return createHmac("sha256", s3StorageConfig().secretAccessKey)
    .update(`direct-upload:${payload}`)
    .digest("base64url");
}

export async function createUpload(user, data) {
  const payload = Buffer.from(JSON.stringify({
    ...data, userId: user.id, expires: Date.now() + uploadExpiresIn * 1000,
  })).toString("base64url");
  return {
    ...await presignPut(data, uploadExpiresIn),
    ticket: `${payload}.${signature(payload)}`,
  };
}

export function readUploadTicket(user, ticket, kind) {
  requireRole(user, "member");
  if (typeof ticket !== "string" || ticket.length > 4000)
    throw fail(400, "上传凭据无效");
  const [payload, mac, extra] = ticket.split(".");
  if (extra !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(mac || "") ||
      !timingSafeEqual(Buffer.from(mac), Buffer.from(signature(payload || ""))))
    throw fail(400, "上传凭据无效");
  const data = JSON.parse(Buffer.from(payload, "base64url").toString());
  if (data.kind !== kind) throw fail(400, "上传凭据与上传入口不符");
  if (data.userId !== user.id || data.expires <= Date.now())
    throw fail(403, "上传凭据已过期，请重新上传");
  return data;
}

export async function verifyUpload({ key, size, contentType }) {
  const object = await headObject(key);
  if (object.size !== size) throw fail(400, "文件大小不符，请重新上传");
  if (object.contentType !== contentType) throw fail(400, "文件类型不符，请重新上传");
}
