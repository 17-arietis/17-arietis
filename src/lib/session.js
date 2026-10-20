import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findSessionUser, hasRole } from "../../server/auth.js";

// React.cache deduplicates within one render request, never between users.
export const getCurrentUser = cache(async () => {
  const jar = await cookies();
  return findSessionUser(jar.get("arietis_session")?.value);
});
export async function requirePageRole(minimum = "user") {
  const user = await getCurrentUser();
  if (!user || user.role === "guest") redirect("/?login=1");
  if (!hasRole(user, minimum)) redirect("/station");
  return user;
}
