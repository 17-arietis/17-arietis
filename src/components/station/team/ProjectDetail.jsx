import "./project-detail.css";
import Link from "next/link";
import {
  formatTimecode,
  projectStatusNames,
  stageNames,
} from "@/lib/workflow.js";
import ProjectEditor from "./ProjectEditor.jsx";
import JoinProjectDialog from "./JoinProjectDialog.jsx";
import ProjectTaskList from "./ProjectTaskList.jsx";

export default function ProjectDetail({
  project,
  onSave,
  onJoin,
  onStatus,
  onSaveTask,
}) {
  return (
    <>
      <Link className="text-button" href="/station/projects">
        ← 返回项目浏览
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PROJECT WORKFLOW</p>
          <h1>{project.title}</h1>
          <p className="heading-description">
            {project.description || "一起把故事做完。"}
          </p>
        </div>
        <div className="workflow-actions">
          {project.permissions.canEdit ? (
            <ProjectEditor project={project} onSave={onSave} />
          ) : null}
          <JoinProjectDialog project={project} onSave={onJoin} />
        </div>
      </div>
      <div className="workflow-meta">
        <span>发布者：{project.creator?.name || "历史项目"}</span>
        <span>{projectStatusNames[project.status]}</span>
        <span>总时长：{formatTimecode(project.durationMs)}</span>
        <span>
          {project.doneTaskCount}/{project.taskCount} 任务完成
        </span>
      </div>
      {!project.durationMs ? (
        <p className="workflow-notice">
          待发布者或管理员补充视频总时长，填写后即可参与。
        </p>
      ) : null}
      {project.canFinish && project.status !== "completed" ? (
        <p className="workflow-notice">
          全部工序已完成，发布者或管理员可以将项目设为已完成。
        </p>
      ) : null}
      <section className="workflow-my-summary">
        <h2>我的任务</h2>
        {project.myTasks.length ? (
          <ul>
            {project.myTasks.map((task) => (
              <li key={task.id}>
                <a href={`#task-${task.id}`}>
                  {stageNames[task.stage]} · {formatTimecode(task.startMs)} —{" "}
                  {formatTimecode(task.endMs)}
                </a>
                <span>
                  {task.status === "done"
                    ? "已完成"
                    : task.status === "in_progress"
                      ? "进行中"
                      : task.ready
                        ? "可以开始"
                        : task.blockedReasons.join("；")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>你还没有认领任务，可以选择工序与时间段参与。</p>
        )}
      </section>
      <ProjectTaskList
        project={project}
        onJoin={onJoin}
        onStatus={onStatus}
        onSaveTask={onSaveTask}
      />
    </>
  );
}
