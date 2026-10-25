import { cleanUser } from "../dto/users.js";
import { getPrisma } from "../db/client.js";
import { fail } from "../../lib/errors.js";
import { requireRole, roles } from "../../lib/roles.js";
import { objectInput, recordId } from "../validation.js";

export async function listUsers(user) {
  requireRole(user, "admin");
  return (
    await getPrisma().user.findMany({
      select: { id: true, email: true, name: true, role: true },
    })
  ).map(cleanUser);
}

export async function changeUserRole(user, id, body) {
  requireRole(user, "admin");
  objectInput(body);
  id = recordId(id);
  const role = body.role;
  if (!roles.includes(role)) throw fail(400, "角色无效");
  if (id === user.id)
    throw fail(400, "不能修改自己的权限，避免失去管理入口");
  const updated = await getPrisma().$transaction(async (db) => {
    await db.user.updateMany({
      where: { id, role: { not: role } },
      data: { role, authVersion: { increment: 1 } },
    });
    const current = await db.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, role: true },
    });
    if (!current) throw fail(404, "用户不存在");
    return current;
  });
  return cleanUser(updated);
}
