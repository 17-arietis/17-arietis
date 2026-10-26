import Link from "next/link";
import { pipeline, projectStatusNames } from "@/lib/workflow.js";
import ProjectEditor from "./ProjectEditor.jsx";

export default function ProjectTimeline({ project, onSave }) {
  return (
    <article className="project-timeline-card">
      <header className="project-timeline-heading">
        <div>
          <span className="station-kicker">
            {projectStatusNames[project.status]} · 发布者{" "}
            {project.creator?.name || "历史项目"}
          </span>
          <h2>
            <Link href={`/station/projects/${project.id}`}>{project.title}</Link>
          </h2>
        </div>
        <span className="project-timeline-total">
          {project.doneTaskCount}/{project.taskCount} 任务完成
        </span>
      </header>
      <ol className="project-timeline" aria-label={`${project.title}制作流程`}>
        {pipeline.map(([stage, name], index) => {
          const tasks = project.taskRanges.filter((task) => task.stage === stage);
          const members = [
            ...new Map(
              tasks
                .filter((task) => task.assignee)
                .map((task) => [task.assignee.id, task.assignee]),
            ).values(),
          ];
          const unassigned = tasks.filter((task) => !task.assignee).length;
          const done = tasks.filter((task) => task.status === "done").length;
          const active = tasks.some((task) =>
            ["in_progress", "submitted"].includes(task.status),
          );
          const state =
            tasks.length && done === tasks.length
              ? "done"
              : active ? "active" : "pending";
          const mine = project.myTasks.some((task) => task.stage === stage);
          return (
            <li key={stage} className={`project-timeline-stage is-${state}`}>
              <div
                className="project-timeline-members"
                aria-label={`${name}负责成员`}
              >
                {members.map((member) => (
                  <span className="project-timeline-member" key={member.id}>
                    {member.name}
                  </span>
                ))}
                {!tasks.length || unassigned ? (
                  <span className="project-timeline-unassigned">
                    {unassigned ? `${unassigned} 个任务待认领` : "待认领"}
                  </span>
                ) : null}
              </div>
              <div className="project-timeline-track">
                <Link
                  className="project-timeline-node"
                  href={`/station/projects/${project.id}#stage-${stage}`}
                  aria-label={`查看${name}任务`}
                >
                  <span aria-hidden="true">{state === "done" ? "✓" : index + 1}</span>
                </Link>
              </div>
              <div className="project-timeline-caption">
                <strong>{name}</strong>
                {mine ? (
                  <span className="project-timeline-mine">我参与</span>
                ) : null}
                <small>{done}/{tasks.length} 已完成</small>
              </div>
            </li>
          );
        })}
      </ol>
      <footer className="project-timeline-footer">
        {!project.durationMs ? (
          <span className="workflow-blocked">待补充视频总时长</span>
        ) : null}
        <div className="workflow-project-actions">
          <Link className="text-button" href={`/station/projects/${project.id}`}>
            查看详情 →
          </Link>
          {project.permissions.canEdit ? (
            <ProjectEditor project={project} onSave={onSave} />
          ) : null}
        </div>
      </footer>
    </article>
  );
}
