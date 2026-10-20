import { endpoint } from "../../../../../server/http.js";
import { updateUser } from "../../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const PATCH = endpoint(updateUser, "admin");
