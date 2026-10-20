import { endpoint } from "../../../../server/http.js";
import { videos, createVideo } from "../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = endpoint(videos, "user");
export const POST = endpoint(createVideo, "admin");
