import { hasRole } from "../../lib/roles.js";
import { pipeline, projectWorkComplete } from "../../lib/workflow.js";
import { taskDto, taskSummary } from "./tasks.js";

export function projectDto(row, user = null, permissions = {}) {
  const tasks = row.tasks || [];
  const done = tasks.filter((task) => task.status === "done").length;
  const myTasks = user
    ? tasks
        .filter((task) => task.userId === user.id)
        .map((task) => {
          const view = taskDto(task, tasks, row, user);
          return {
            ...taskSummary(task),
            ready: view.ready,
            blockedReasons: view.blockedReasons,
          };
        })
    : [];
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    durationMs: row.durationMs == null ? null : Number(row.durationMs),
    createdBy: row.createdBy,
    creator: row.creator
      ? { id: row.creator.id, name: row.creator.name }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    taskCount: tasks.length,
    doneTaskCount: done,
    progress: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
    isPublisher: !!user && row.createdBy === user.id,
    isParticipant: myTasks.length > 0,
    permissions: {
      canEdit: !!permissions.canEdit,
      canJoin:
        !!user &&
        hasRole(user, "member") &&
        row.status === "in_progress" &&
        !!row.durationMs,
    },
    canFinish: projectWorkComplete(tasks, row.durationMs),
    myTasks,
    taskRanges: tasks.map(taskSummary),
    members: [
      ...new Map(
        tasks
          .filter((task) => task.assignee)
          .map((task) => [
            task.userId,
            { id: task.assignee.id, name: task.assignee.name },
          ]),
      ).values(),
    ],
    stages: pipeline.map(([stage, name]) => {
      const group = tasks.filter((task) => task.stage === stage);
      const complete = group.filter((task) => task.status === "done").length;
      return {
        stage,
        name,
        count: group.length,
        done: complete,
        progress: group.length
          ? Math.round((complete / group.length) * 100)
          : 0,
      };
    }),
  };
}
