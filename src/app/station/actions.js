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
import { fail, publicError } from "../../lib/errors.js";
import { subtitleDiff, subtitleDiffOptions } from "../../server/services/subtitle-diff.js";
import { preparePosterUpload as preparePoster } from "../../server/services/posters.js";
import {
  prepareTaskUpload as prepareTask,
  completeTaskUpload,
  downloadTaskFile,
} from "../../server/services/task-files.js";

async function mutate(operation, select = () => ({ ok: true })) {
  let result;
  try {
    result = await operation(await getCurrentUser());
  } catch (error) {
    const { status, message } = publicError(error);
    if (status >= 500) console.error(error.message);
    if (status === 409) revalidatePath("/station", "layout");
    return { error: message };
  }
  revalidatePath("/station", "layout");
  return select(result);
}

function posterTicket(input, ticket) {
  if (input?.poster !== undefined && input.poster !== "")
    throw fail(400, "请上传封面图片文件");
  return ticket ?? null;
}

export async function saveSeries(input, ticket) {
  return mutate((user) => {
    const file = posterTicket(input, ticket);
    return input?.id == null
      ? createSeries(user, input, file)
      : updateSeries(user, input.id, input, file);
  });
}

export async function saveVideo(input, ticket) {
  return mutate((user) => {
    const file = posterTicket(input, ticket);
    return input?.id == null
      ? createVideo(user, input, file)
      : updateVideo(user, input.id, input, file);
  });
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

async function prepareUpload(operation) {
  try {
    return await operation(await getCurrentUser());
  } catch (error) {
    return { error: publicError(error).message };
  }
}

export async function preparePosterUpload(target, input) {
  return prepareUpload((user) => preparePoster(user, target, input));
}

export async function prepareTaskUpload(taskId, input) {
  return prepareUpload((user) => prepareTask(user, taskId, input));
}

export async function finishTaskUpload(ticket) {
  return mutate(
    (user) => completeTaskUpload(user, ticket),
    ({ videoId }) => ({
      ok: true,
      message: videoId
        ? "视频已上传，任务成果和视频展示页已同步更新。"
        : "文本 / 字幕成果已上传。",
    }),
  );
}

export async function getTaskDownload(fileId) {
  try { return await downloadTaskFile(await getCurrentUser(), fileId); }
  catch (error) { return { error: publicError(error).message }; }
}

export async function getSubtitleDiffOptions(taskId) {
  try { return await subtitleDiffOptions(await getCurrentUser(), taskId); }
  catch (error) { return { error: publicError(error).message }; }
}

export async function getSubtitleDiff(taskId, beforeId, afterId) {
  try { return await subtitleDiff(await getCurrentUser(), taskId, beforeId, afterId); }
  catch (error) { return { error: publicError(error).message }; }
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
