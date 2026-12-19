import { hasRole } from "../../lib/roles.js";
import { taskReadiness, previousStage, overlaps, taskVideoId } from "../../lib/workflow.js";

export function taskSummary(task) {
  return {
    id: task.id,
    stage: task.stage,
    status: task.status,
    userId: task.userId,
    startMs: task.startMs == null ? null : Number(task.startMs),
    endMs: task.endMs == null ? null : Number(task.endMs),
    assignee: task.assignee
      ? { id: task.assignee.id, name: task.assignee.name }
      : null,
  };
}

export function taskDto(task, tasks, project, user) {
  const readiness = taskReadiness(task, tasks, project.durationMs);
  const active = project.status === "in_progress";
  const manage = !!user && (user.role === "admin" || task.userId === user.id);
  return {
    ...taskSummary(task),
    projectId: project.id,
    files: (task.files || []).map((file) => ({ id: file.id, name: file.originalName, version: file.version, size: Number(file.sizeBytes), createdAt: file.createdAt.toISOString() })),
    videoId: task.stage === "encoding" && task.files?.length ? taskVideoId(task.id) : null,
    dependencies: readiness.upstream.map(taskSummary),
    dependents: tasks
      .filter(
        (other) =>
          previousStage(other.stage) === task.stage && overlaps(task, other),
      )
      .map(taskSummary),
    missingRanges: readiness.missingRanges,
    blockedReasons: [
      ...(!active ? ["项目当前未开放制作"] : []),
      ...readiness.reasons,
    ],
    ready: active && readiness.ready,
    isMine: !!user && task.userId === user.id,
    permissions: {
      canUpload: active && manage && hasRole(user, "member"),
      canStart:
        active && manage && task.status === "pending" && readiness.ready,
      canComplete:
        active &&
        manage &&
        ["in_progress", "submitted"].includes(task.status) &&
        readiness.ready,
      canEdit:
        active &&
        manage &&
        (user.role === "admin" || task.status === "pending"),
      canReset: active && user?.role === "admin" && task.status !== "pending",
    },
  };
}
