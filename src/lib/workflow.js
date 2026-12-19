export const pipeline = [
  ["translation", "翻译"],
  ["timing", "时轴"],
  ["proofreading", "校对"],
  ["encoding", "压制"],
];

export const projectStatusNames = {
  in_progress: "进行中",
  paused: "已暂停",
  completed: "已完成",
  cancelled: "已取消",
};

export const taskStatusNames = {
  pending: "待开始",
  in_progress: "进行中",
  submitted: "已提交",
  done: "已完成",
};

export const stageNames = Object.fromEntries(pipeline);
export const taskVideoId = (taskId) => `task-${taskId}`;
export const previousStage = (stage) =>
  pipeline[pipeline.findIndex(([key]) => key === stage) - 1]?.[0];

export function hasRange(task) {
  return (
    task.startMs != null &&
    task.endMs != null &&
    Number.isSafeInteger(Number(task.startMs)) &&
    Number.isSafeInteger(Number(task.endMs)) &&
    Number(task.startMs) >= 0 &&
    Number(task.endMs) > Number(task.startMs)
  );
}

export function overlaps(a, b) {
  return (
    hasRange(a) &&
    hasRange(b) &&
    Number(a.startMs) < Number(b.endMs) &&
    Number(a.endMs) > Number(b.startMs)
  );
}

// Clip and merge intervals; a finished neighbour never hides an unclaimed gap.
export function missingRanges(startMs, endMs, tasks) {
  let cursor = Number(startMs);
  const end = Number(endMs),
    missing = [];
  const ranges = tasks
    .filter(hasRange)
    .map((task) => [Number(task.startMs), Number(task.endMs)])
    .filter(([start, stop]) => start < end && stop > cursor)
    .sort((a, b) => a[0] - b[0]);
  for (const [start, stop] of ranges) {
    if (start > cursor)
      missing.push({ startMs: cursor, endMs: Math.min(start, end) });
    cursor = Math.max(cursor, Math.min(stop, end));
  }
  if (cursor < end) missing.push({ startMs: cursor, endMs: end });
  return missing;
}

export function taskReadiness(task, tasks, durationMs) {
  const stage = previousStage(task.stage);
  const upstream = stage
    ? tasks.filter((other) => other.stage === stage && overlaps(task, other))
    : [];
  const missing =
    stage && hasRange(task)
      ? missingRanges(task.startMs, task.endMs, upstream)
      : [];
  const reasons = [];
  if (!durationMs) reasons.push("发布者尚未填写视频总时长");
  if (!hasRange(task)) reasons.push("任务尚未设置时间范围");
  else if (
    durationMs &&
    (Number(task.endMs) > Number(durationMs) ||
      (task.stage === "encoding" &&
        (Number(task.startMs) !== 0 ||
          Number(task.endMs) !== Number(durationMs))))
  )
    reasons.push("任务时间范围与视频总时长不符");
  if (!task.userId) reasons.push("任务尚未分配负责人");
  if (task.assignee?.role && !["member", "admin"].includes(task.assignee.role))
    reasons.push("负责人已不是字幕组成员，请管理员重新分配任务");
  if (missing.length)
    reasons.push(`前序${stageNames[stage]}还有未认领的时间段`);
  if (upstream.some((other) => other.status !== "done"))
    reasons.push(`等待前序${stageNames[stage]}完成`);
  return {
    ready: reasons.length === 0,
    reasons,
    missingRanges: missing,
    upstream,
  };
}

export function projectWorkComplete(tasks, durationMs) {
  if (
    !durationMs ||
    !tasks.length ||
    tasks.some((task) => task.status !== "done" || !hasRange(task))
  )
    return false;
  return pipeline.every(([stage]) => {
    const group = tasks.filter((task) => task.stage === stage);
    return (
      group.length > 0 &&
      !missingRanges(0, durationMs, group).length &&
      group.every(
        (task) =>
          Number(task.endMs) <= Number(durationMs) &&
          (stage !== "encoding" ||
            (Number(task.startMs) === 0 &&
              Number(task.endMs) === Number(durationMs))),
      )
    );
  });
}

export function formatTimecode(value) {
  if (value == null) return "未设置";
  const ms = Number(value),
    seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

export function parseTimecode(value) {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(
    String(value || "").trim(),
  );
  if (!match || Number(match[2]) > 59 || Number(match[3]) > 59) return null;
  const result =
    ((Number(match[1] || 0) * 60 + Number(match[2])) * 60 + Number(match[3])) *
      1000 +
    Number((match[4] || "").padEnd(3, "0"));
  return Number.isSafeInteger(result) ? result : null;
}
