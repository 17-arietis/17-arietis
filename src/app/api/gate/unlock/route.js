import { endpoint, cookie } from "../../../../server/http.js";
import { unlockGate, gateCookieName, gateMaxAge } from "../../../../server/auth/gate.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = endpoint(async ({ body, address }) => ({
  data: { unlocked: true },
  cookies: [cookie(gateCookieName, await unlockGate(body, address), gateMaxAge)],
}));
