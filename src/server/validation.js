import { fail } from "../lib/errors.js";

export function objectInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw fail(400, "提交内容格式不正确");
  return input;
}
export function integerId(value, label = "记录") {
  if (!/^[1-9]\d*$/.test(String(value))) throw fail(400, `${label} ID 无效`);
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id > 2147483647)
    throw fail(400, `${label} ID 无效`);
  return id;
}

export function milliseconds(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum)
    throw fail(400, `${label}须为有效的毫秒数`);
  return BigInt(value);
}
export function recordId(value) {
  return field({ id: value == null ? value : String(value) }, "id", 200);
}

export function field(body, name, maxLen = 200, required = true) {
  const value = body?.[name];
  if (value == null && !required) return "";
  if (
    typeof value !== "string" ||
    (required && !value.trim()) ||
    value.length > maxLen
  )
    throw fail(400, `${name} 格式不正确`);
  return value.trim();
}
export function removedFields(body, names) {
  for (const name of names)
    if (Object.hasOwn(body, name)) throw fail(400, `字段 ${name} 已移除`);
}
export function emailField(body) {
  const email = field(body, "email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw fail(400, "请输入有效邮箱");
  return email;
}

export function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
export function assetUrl(value) {
  if (
    !value ||
    /^\/(?:posters|assets)\/[\w/-]+\.(svg|png|jpe?g|webp|avif|gif)$/.test(
      value,
    )
  )
    return;
  if (!httpsUrl(value)) throw fail(400, "封面须为 HTTPS 地址或站内图片路径");
}
export function tagList(value) {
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
