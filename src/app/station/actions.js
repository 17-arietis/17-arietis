"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, signOut } from "../../server/auth/auth.js";
import { createSeries, updateSeries } from "../../server/services/series.js";
import { createVideo, updateVideo } from "../../server/services/videos.js";
import {
  createProject,
  updateProject,
} from "../../server/services/projects.js";
import {
  joinProject,
  updateTask,
  changeTaskStatus,
} from "../../server/services/tasks.js";
import { changeUserRole } from "../../server/services/users.js";
import { publicError } from "../../lib/errors.js";

async function mutate(operation) {
  try {
    await operation(await getCurrentUser());
  } catch (error) {
    const { status, message } = publicError(error);
    if (status >= 500) console.error(error.message);
    if (status === 409) revalidatePath("/station", "layout");
    return { error: message };
  }
  revalidatePath("/station", "layout");
  return { ok: true };
}

export async function saveSeries(input) {
  return mutate((user) =>
    input?.id == null
      ? createSeries(user, input)
      : updateSeries(user, input.id, input),
  );
}

export async function saveVideo(input) {
  return mutate((user) =>
    input?.id == null
      ? createVideo(user, input)
      : updateVideo(user, input.id, input),
  );
}

export async function saveProject(input) {
  return mutate((user) =>
    input?.id == null
      ? createProject(user, input)
      : updateProject(user, input.id, input),
  );
}

export async function participateInProject(input) {
  return mutate((user) => joinProject(user, input?.projectId, input));
}

export async function saveTask(input) {
  return mutate((user) => updateTask(user, input?.taskId, input));
}

export async function setTaskStatus(input) {
  return mutate((user) => changeTaskStatus(user, input?.taskId, input));
}

export async function changeMemberRole(input) {
  return mutate((user) => changeUserRole(user, input?.id, input));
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
  redirect(`/station${query ? `?q=${encodeURIComponent(query)}` : ""}`);
}

export async function searchSeries(formData) {
  const query = String(formData.get("q") || "").trim();
  redirect(`/station/series${query ? `?q=${encodeURIComponent(query)}` : ""}`);
}
