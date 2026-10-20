import { endpoint } from "../../../../../server/http.js";
import { register } from "../../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = endpoint(register);
