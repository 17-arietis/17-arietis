import { getPrisma, production } from "./db.js";
import { hash, token } from "./security.js";

export const roleOrder = { guest: 0, user: 1, member: 2, admin: 3 };
export const roles = Object.keys(roleOrder);
export const fail = (status, message) =>
  Object.assign(new Error(message), { status });
export const cleanUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
});
export function hasRole(user, minimum) {
  return (
    !!user &&
    Object.hasOwn(roleOrder, user.role) &&
    roleOrder[user.role] >= roleOrder[minimum]
  );
}
export function requireRole(user, minimum) {
  if (!user) throw fail(401, "请先登录");
  if (!hasRole(user, minimum)) throw fail(403, "当前账号没有访问权限");
}
export async function findSessionUser(raw) {
  if (!raw) return null;
  const session = await getPrisma().session.findFirst({
    where: { token: hash(raw), expires: { gt: BigInt(Date.now()) } },
    select: {
      user: { select: { id: true, email: true, name: true, role: true } },
    },
  });
  return session?.user ? cleanUser(session.user) : null;
}
export async function createSession(user, db = getPrisma()) {
  const raw = token();
  await db.session.create({
    data: {
      token: hash(raw),
      userId: user.id,
      expires: BigInt(Date.now() + 7 * 86400000),
    },
  });
  return {
    user: cleanUser(user),
    cookie: cookie("arietis_session", raw, 7 * 86400),
  };
}
export function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${production ? "; Secure" : ""}`;
}
export function parseCookies(header = "") {
  return Object.fromEntries(
    header.split(";").flatMap((part) => {
      const index = part.indexOf("=");
      if (index < 0) return [];
      try {
        return [
          [
            part.slice(0, index).trim(),
            decodeURIComponent(part.slice(index + 1).trim()),
          ],
        ];
      } catch {
        return [];
      }
    }),
  );
}
export async function limit(key, max = 10, window = 900000) {
  const now = Date.now(),
    id = hash(key);
  const row = await getPrisma().$transaction(async (db) => {
    await db.rateLimit.updateMany({
      where: { id, expires: { lt: BigInt(now) } },
      data: { hits: 0, expires: BigInt(now + window) },
    });
    return db.rateLimit.upsert({
      where: { id },
      create: { id, hits: 1, expires: BigInt(now + window) },
      update: { hits: { increment: 1 } },
      select: { hits: true },
    });
  });
  if (row.hits > max) throw fail(429, "尝试次数过多，请稍后再试");
}
