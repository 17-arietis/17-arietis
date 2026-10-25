import { endpoint } from "../../../../server/http.js";
import { updateVideo } from "../../../../server/services/videos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = endpoint(async ({ user, params, body }) => ({
  data: { video: await updateVideo(user, params.id, body) },
}));
