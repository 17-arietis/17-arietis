import { endpoint } from "../../../server/http.js";
import { listSeries, createSeries } from "../../../server/services/series.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = endpoint(async ({ user }) => ({
  data: { series: await listSeries(user) },
}));
export const POST = endpoint(async ({ user, body }) => ({
  status: 201,
  data: { series: await createSeries(user, body) },
}));
