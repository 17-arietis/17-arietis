import { endpoint } from "../../../../../server/http.js";
import { updateSeries } from "../../../../../server/handlers.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const PATCH = endpoint(updateSeries, "admin");
