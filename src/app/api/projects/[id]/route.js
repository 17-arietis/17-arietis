import { endpoint } from "../../../../server/http.js";
import { updateProject } from "../../../../server/services/projects.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = endpoint(async ({ user, params, body }) => ({
  data: { project: await updateProject(user, params.id, body) },
}));
