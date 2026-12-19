import { endpoint } from "../../../server/http.js";
import { getPosterUrl } from "../../../server/services/posters.js";

export const runtime = "nodejs";

export const GET = endpoint(async ({ user, params }) => {
  const location = await getPosterUrl(user, params.filename);
  return new Response(null, {
    status: 307,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
});
