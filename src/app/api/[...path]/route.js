import { jsonResponse } from "../../../../server/http.js";
const missing = () => jsonResponse({ error: "接口不存在" }, 404);
export const GET = missing;
export const POST = missing;
export const PATCH = missing;
export const PUT = missing;
export const DELETE = missing;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
