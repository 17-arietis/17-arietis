// Exercise the actual Next Route Handler exports with Web Requests.
const routes = [
  ["health", "health"],
  ["gate/unlock", "gate/unlock"],
  ...["me", "register", "verify", "login", "logout", "demo"].map((name) => [
    `auth/${name}`,
    `auth/${name}`,
  ]),
  ["videos/([^/]+)/play", "videos/[id]/play"],
  ["videos/([^/]+)", "videos/[id]"],
  ["videos", "videos"],
  ["series/([^/]+)", "series/[id]"],
  ["series", "series"],
  ["projects/([^/]+)", "projects/[id]"],
  ["projects", "projects"],
  ["users/([^/]+)", "users/[id]"],
  ["users", "users"],
];
export async function routeRequest(request) {
  const pathname = new URL(request.url).pathname.replace(/^\/api\//, "");
  for (const [pattern, file] of routes) {
    const match = pathname.match(new RegExp(`^${pattern}$`));
    if (!match) continue;
    const module = await import(`../src/app/api/${file}/route.js`);
    const handler = module[request.method];
    if (!handler) return new Response(null, { status: 405 });
    return handler(request, {
      params: Promise.resolve(
        match[1] ? { id: decodeURIComponent(match[1]) } : {},
      ),
    });
  }
  const { GET } = await import("../src/app/api/[...path]/route.js");
  return GET(request);
}
