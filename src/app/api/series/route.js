import { endpoint } from "../../../../server/http.js";
import { series, createSeries } from "../../../../server/handlers.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = endpoint(series, "user");
export const POST = endpoint(createSeries, "admin");
