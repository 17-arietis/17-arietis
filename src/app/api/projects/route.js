import { endpoint } from "../../../../server/http.js";
import { projects, createProject } from "../../../../server/handlers.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = endpoint(projects, "member");
export const POST = endpoint(createProject, "member");
