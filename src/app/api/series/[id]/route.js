import { endpoint } from "../../../../server/http.js";
import { updateSeries } from "../../../../server/dto/series.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = endpoint(async ({ user, params, body }) => ({
  data: { series: await updateSeries(user, params.id, body) },
}));
