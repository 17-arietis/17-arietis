"use client";

import ProjectEditor from "./ProjectEditor.jsx";

const stages = ["翻译", "时轴", "校对", "压制"];
const statusNames = {
  in_progress: "进行中",
  paused: "已暂停",
  cancelled: "已取消",
  completed: "已完成",
};
const percent = (value) => Math.max(0, Math.min(100, Number(value) || 0));

export default function StationProjects({ projects, onSave }) {
  const active = projects.filter((project) => project.status === "in_progress");
  const complete = projects.filter(
    (project) => project.status === "completed",
  ).length;
  return (
    <>
      <div className="station-stats">
        {[
          [active.length, "进行中的项目"],
          [complete, "已完成的作品"],
          [projects.length, "全部制作项目"],
        ].map(([number, label]) => (
          <div key={label}>
            <b>{String(number).padStart(2, "0")}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="station-section-title">
        <h2>
          组内项目 <small>PROJECTS</small>
        </h2>
        <span>一起把故事做完</span>
      </div>
      <div className="station-project-list">
        {projects.map((project) => (
          <article key={project.id} className="station-project-card">
            <span className="station-project-symbol" aria-hidden="true">
              ✳
            </span>
            <div className="station-project-info">
              <span className="station-kicker">
                {`${project.doneTaskCount}/${project.taskCount} 任务完成`} /{" "}
                {statusNames[project.status] || "进行中"}
              </span>
              <h2>{project.title}</h2>
              <p>
                {project.description || "每一小段努力，都会成为完整的故事。"}
              </p>
              <div className="station-mini-pipeline">
                {stages.map((name, index) => {
                  const stage = project.stages?.find(
                    (item) => item.name === name,
                  );
                  return (
                    <span
                      key={name}
                      className={
                        stage && percent(stage.progress) >= 100 ? "done" : ""
                      }
                    >
                      {stage && percent(stage.progress) >= 100 ? "✓ " : ""}
                      {name}
                      {stage ? ` ${percent(stage.progress)}%` : ""}
                      {index < 3 ? " →" : ""}
                    </span>
                  );
                })}
              </div>
            </div>
            <div className="station-project-progress">
              <strong>
                {percent(project.progress)}
                <small>%</small>
              </strong>
              <span>按已完成任务统计</span>
              <progress
                aria-label={`${project.title}整体进度`}
                max="100"
                value={percent(project.progress)}
              />
            </div>
            <ProjectEditor project={project} onSave={onSave} />
          </article>
        ))}
      </div>
      {!projects.length ? (
        <div className="station-empty">
          <h3>新的项目正在酝酿</h3>
          <p>创建项目后，就可以在这里跟进制作进度。</p>
        </div>
      ) : null}
    </>
  );
}
