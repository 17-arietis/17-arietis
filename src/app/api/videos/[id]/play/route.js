import { endpoint } from "../../../../../server/http.js";
import { playVideo } from "../../../../../server/dto/videos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = endpoint(async ({ user, params }) => ({
  data: await playVideo(user, params.id),
}));
