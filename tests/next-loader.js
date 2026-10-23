const nextModules = new Set(["next/server", "next/headers", "next/navigation"]);
export function resolve(specifier, context, nextResolve) {
  return nextResolve(nextModules.has(specifier) ? specifier + ".js" : specifier, context);
}
