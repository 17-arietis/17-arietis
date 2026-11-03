export class RolePermissionError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "RolePermissionError";
    this.status = status;
  }
}

export const roleOrder = { guest: 0, user: 1, member: 2, admin: 3 };
export const roles = Object.keys(roleOrder);

export function hasRole(user, minimum) {
  return (
    !!user &&
    Object.hasOwn(roleOrder, user.role) &&
    roleOrder[user.role] >= roleOrder[minimum]
  );
}

export function requireRole(user, minimum, { raiseOnPermissions = true } = {}) {
  if (hasRole(user, minimum)) return true;
  if (!raiseOnPermissions) return false;
  if (!user) throw new RolePermissionError(401, "请先登录");
  throw new RolePermissionError(403, "当前账号没有访问权限");
}

export const roleNames = {
  guest: "游客 / 无权限",
  user: "普通用户",
  member: "字幕组成员",
  admin: "管理员",
};
export const roleOptions = roles.map((value) => ({
  value,
  label: roleNames[value],
}));
