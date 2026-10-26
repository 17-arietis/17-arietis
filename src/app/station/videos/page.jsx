import { redirect } from "next/navigation";

// Keep existing catalogue bookmarks working after moving the series collection.
export default async function Page({ searchParams }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) query.append(key, item);
    }
  }
  redirect(`/station/series${query.size ? `?${query}` : ""}`);
}
