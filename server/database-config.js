import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const projectRoot = process.cwd();

export function databaseConfig(env = process.env) {
  const value = env.DATABASE_URL?.trim();
  if (!value)
    throw new Error(
      "请在 .env 中配置 DATABASE_URL（file: 本地文件或 libsql: 远程服务）",
    );
  if (value.startsWith("file:")) {
    if (env.VERCEL)
      throw new Error("Vercel 请使用远程 libSQL 数据库，本地文件不能持久保存");
    // This is a configured database location, not an asset to bundle for Vercel.
    const filename = value.startsWith("file://")
      ? fileURLToPath(value)
      : path.resolve(/* turbopackIgnore: true */ projectRoot, value.slice(5));
    return { url: pathToFileURL(filename).href, filename };
  }
  const url = new URL(value);
  if (!["libsql:", "https:", "http:"].includes(url.protocol))
    throw new Error("DATABASE_URL 仅支持 file:、libsql:、https: 或 http:");
  return {
    url: url.href,
    authToken: env.TURSO_AUTH_TOKEN?.trim() || undefined,
  };
}
