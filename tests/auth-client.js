import { routeRequest } from "./route-request.js";

const base = "http://127.0.0.1:3000";
export function client(initialCookies = {}) {
  const jar = { ...initialCookies };
  async function send(path, options = {}) {
    const response = await routeRequest(new Request(base + path, {
      ...options,
      headers: {
        Cookie: Object.entries(jar).map(([key, value]) => key + "=" + value).join("; "),
        ...options.headers,
      },
    }));
    for (const raw of response.headers.getSetCookie()) {
      const [pair] = raw.split(";");
      const index = pair.indexOf("=");
      jar[pair.slice(0, index)] = pair.slice(index + 1);
    }
    return { status: response.status, data: await response.json(), response };
  }
  const api = (path, body, method = "POST", headers = {}) => send(path, {
    method: body === undefined ? "GET" : method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  async function authPost(path, body) {
    const csrf = await api("/api/auth/csrf");
    return send(path, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
      body: new URLSearchParams({ ...body, csrfToken: csrf.data.csrfToken, callbackUrl: base + "/station" }).toString(),
    });
  }
  api.signIn = async (provider, credentials) => {
    const result = await authPost("/api/auth/callback/" + provider, credentials);
    const url = new URL(result.data.url);
    const error = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    const session = error ? null : (await api("/api/auth/session")).data;
    return { ...result, error, code, data: session };
  };
  api.signOut = () => authPost("/api/auth/signout", {});
  api.updateSession = async (data) => {
    const csrf = await api("/api/auth/csrf");
    return api("/api/auth/session", { csrfToken: csrf.data.csrfToken, data });
  };
  api.cookies = () => ({ ...jar });
  return api;
}
