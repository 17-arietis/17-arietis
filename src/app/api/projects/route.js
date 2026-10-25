import { endpoint } from "../../../server/http.js";
import { listProjects, createProject } from "../../../server/services/projects.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = endpoint(async ({ user }) => ({
  data: { projects: await listProjects(user) },
}));
export const POST = endpoint(async ({ user, body }) => ({
  status: 201,
  data: { project: await createProject(user, body) },
}));
