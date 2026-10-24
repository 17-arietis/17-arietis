import { endpoint } from "../../../../server/http.js";
import { production } from "../../../../server/config.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = endpoint(async ({ user }) => ({
  data: { user, development: !production },
}));
