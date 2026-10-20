import { endpoint } from "../../../../../../server/http.js";
import { play } from "../../../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = endpoint(play, "user");
