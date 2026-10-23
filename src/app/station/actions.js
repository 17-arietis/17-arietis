"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/session.js";
import { executeStationMutation } from "../../../server/station-mutations.js";
import { signOut } from "../../../server/auth-session.js";

async function mutate(operation, input) {
  const result = await executeStationMutation(
    await getCurrentUser(),
    operation,
    input,
  );
  if (result.ok) revalidatePath("/station", "layout");
  return result;
}

export async function saveSeries(input) {
  return mutate("series", input);
}

export async function saveVideo(input) {
  return mutate("video", input);
}

export async function saveProject(input) {
  return mutate("project", input);
}

export async function changeMemberRole(input) {
  return mutate("role", input);
}

export async function logoutAction() {
  try {
    await signOut({ redirect: false });
  } catch {
    return { error: "退出失败，请稍后重试。" };
  }
  redirect("/");
}

export async function searchVideos(formData) {
  const query = String(formData.get("q") || "").trim();
  redirect(`/station/videos${query ? `?q=${encodeURIComponent(query)}` : ""}`);
}
