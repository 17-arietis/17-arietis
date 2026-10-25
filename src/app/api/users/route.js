import { endpoint } from "../../../server/http.js";
import { listUsers } from "../../../server/services/users.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = endpoint(async ({ user }) => ({
  data: { users: await listUsers(user) },
}));
