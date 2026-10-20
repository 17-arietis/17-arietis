import { endpoint } from "../../../../../server/http.js";
import { updateVideo } from "../../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const PATCH = endpoint(updateVideo, "admin");
