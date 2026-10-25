import { endpoint } from "../../../server/http.js";
import { listVideos, createVideo } from "../../../server/services/videos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = endpoint(async ({ user }) => ({
  data: { videos: await listVideos(user) },
}));
export const POST = endpoint(async ({ user, body }) => ({
  status: 201,
  data: { video: await createVideo(user, body) },
}));
