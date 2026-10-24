import { endpoint } from "../../../../server/http.js";
import { register } from "../../../../server/auth/credentials.js";
import { gateCookieName } from "../../../../server/auth/gate.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = endpoint(async ({ body, request, address }) => ({
  data: await register(body, request.cookies.get(gateCookieName)?.value, address),
}));
