import { auth } from "./auth-session.js";
import { production } from "./db.js";
import { fail, parseCookies, requireRole } from "./auth.js";

const MAX_BODY = 100 * 1024;
async function readJson(request) {
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("content-type") || "",
    )
  )
    throw fail(415, "请使用 JSON 请求");
  if (Number(request.headers.get("content-length")) > MAX_BODY)
    throw fail(413, "请求内容过大");
  const reader = request.body?.getReader();
  if (!reader) throw fail(400, "请求内容格式不正确");
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        throw fail(413, "请求内容过大");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw fail(400, "请求内容格式不正确");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw fail(400, "请求内容格式不正确");
  return body;
}
function checkOrigin(request) {
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw fail(403, "请求来源不允许");
  const expected = process.env.APP_ORIGIN;
  if (production && !expected) throw fail(503, "请配置 APP_ORIGIN");
  const origin = request.headers.get("origin");
  const requestUrl = new URL(request.url);
  // Next may normalize request.url to localhost even when the browser used 127.0.0.1.
  const host = request.headers.get("host") || requestUrl.host;
  const local =
    /^(localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) &&
    requestUrl.protocol === "http:";
  if (origin && origin !== (expected || (local ? `http://${host}` : "")))
    throw fail(403, "请求来源不允许");
}
export function jsonResponse(data, status = 200, cookies = []) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(JSON.stringify(data), { status, headers });
}
function errorResponse(error) {
  const status = error.status || 500;
  if (status >= 500) console.error(error.message);
  return jsonResponse(
    {
      error:
        status >= 500 && status !== 503
          ? "服务暂时不可用，请稍后重试"
          : error.message,
    },
    status,
  );
}
export function endpoint(handler, minimum) {
  const authenticated = auth(async (request, context = {}) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
        checkOrigin(request);
      const body = ["GET", "HEAD", "OPTIONS"].includes(request.method)
        ? {}
        : await readJson(request);
      const cookies = parseCookies(request.headers.get("cookie") || "");
      const user = request.auth?.user || null;
      if (minimum) requireRole(user, minimum);
      const params = (await context.params) || {};
      // Vercel overwrites this header; untrusted forwarding headers are ignored locally.
      const address = production
        ? request.headers.get("x-vercel-forwarded-for") || "unknown"
        : "local";
      const result = await handler({
        request,
        body,
        user,
        cookies,
        params,
        address,
      });
      return jsonResponse(
        result.data,
        result.status || 200,
        result.cookies || [],
      );
    } catch (error) {
      return errorResponse(error);
    }
  });
  return async (request, context) => {
    try {
      return await (await authenticated)(request, context);
    } catch (error) {
      return errorResponse(error);
    }
  };
}
