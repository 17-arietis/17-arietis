import { endpoint } from "../../../../../server/http.js";
import { verify } from "../../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = endpoint(verify);
