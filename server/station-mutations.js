import { fail, requireRole } from "./auth.js";
import { field } from "./resources.js";
import {
  createSeries,
  updateSeries,
  createVideo,
  updateVideo,
  createProject,
  updateProject,
  updateUser,
} from "./handlers.js";

// Shared by Server Actions; callers must supply the user from the server session.
// The HTTP handlers still serve existing API clients and share all field validation.
export async function executeStationMutation(user, operation, input) {
  try {
    requireRole(user, operation === "project" ? "member" : "admin");
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw fail(400, "提交内容格式不正确");
    const { id, ...body } = input;
    const params =
      id == null ? {} : { id: field({ id: String(id) }, "id", 200) };
    if (operation === "series") {
      await (id == null ? createSeries : updateSeries)({ user, body, params });
    } else if (operation === "video") {
      await (id == null ? createVideo : updateVideo)({ user, body, params });
    } else if (operation === "project") {
      await (id == null ? createProject : updateProject)({
        user,
        body,
        params,
      });
    } else if (operation === "role") {
      if (id == null) throw fail(400, "请选择成员");
      await updateUser({ user, body, params });
    } else {
      throw fail(400, "不支持的操作");
    }
    return { ok: true };
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(error.message);
    return {
      error:
        status >= 500 && status !== 503
          ? "服务暂时不可用，请稍后重试。"
          : error.message,
    };
  }
}
