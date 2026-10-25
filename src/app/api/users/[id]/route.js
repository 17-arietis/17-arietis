import { endpoint } from "../../../../server/http.js";
import { changeUserRole } from "../../../../server/services/users.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = endpoint(async ({ user, params, body }) => ({
  data: { user: await changeUserRole(user, params.id, body) },
}));
