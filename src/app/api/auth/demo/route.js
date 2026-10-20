import { endpoint, jsonResponse } from "../../../../../server/http.js";
import { demo } from "../../../../../server/handlers.js";
import { production } from "../../../../../server/db.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const preview = endpoint(demo);
export const POST = (request, context) =>
  production
    ? jsonResponse({ error: "接口不存在" }, 404)
    : preview(request, context);
