import { handlers } from "../../../../server/auth/auth.js";
import { cookie } from "../../../../server/http.js";
import { gateCookieName } from "../../../../server/auth/gate.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const { GET } = handlers;

export async function POST(request) {
  const response = await handlers.POST(request);
  if (new URL(request.url).pathname.endsWith("/callback/verification")) {
    // Auth.js owns the session cookie. Only retire our separate registration
    // gate after a successful verification, for redirects and client signIn().
    const destination = response.headers.get("location") ||
      (await response.clone().json().catch(() => null))?.url;
    if (destination && !new URL(destination, request.url).searchParams.has("error"))
      response.headers.append("Set-Cookie", cookie(gateCookieName, "", 0));
  }
  return response;
}
