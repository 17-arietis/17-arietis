import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { hasRole } from "../../server/auth.js";
import { auth } from "../../server/auth-session.js";

// React.cache deduplicates within one render request, never between users.
export const getCurrentUser = cache(async () => {
  return (await auth())?.user || null;
});
export async function requirePageRole(minimum = "user") {
  const user = await getCurrentUser();
  if (!user || user.role === "guest") redirect("/?login=1");
  if (!hasRole(user, minimum)) redirect("/station");
  return user;
}
