import { pipeline } from "../../lib/workflow.js";

export function projectDto(row) {
  const { tasks } = row;
  const count = tasks?.length || 0,
    done = tasks?.filter((task) => task.status === "done").length || 0;
  const members = [
    ...new Map(
      (tasks || [])
        .filter((task) => task.assignee)
        .map((task) => [
          task.userId,
          { id: task.assignee.id, name: task.assignee.name },
        ]),
    ).values(),
  ];
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    createdBy: row.createdBy,
    creator: row.creator ? { id: row.creator.id, name: row.creator.name } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    taskCount: count,
    doneTaskCount: done,
    progress: count ? Math.round((done / count) * 100) : 0,
    members,
    stages: pipeline.map(([stage, name]) => {
      const group = (tasks || []).filter((task) => task.stage === stage);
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
