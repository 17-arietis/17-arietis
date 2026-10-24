import { endpoint } from "../../../../server/http.js";
import { updateUser } from "../../../../server/dto/users.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = endpoint(async ({ user, params, body }) => ({
  data: { user: await updateUser(user, params.id, body) },
}));
