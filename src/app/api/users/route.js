import { endpoint } from "../../../../server/http.js";
import { users } from "../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = endpoint(users, "admin");
