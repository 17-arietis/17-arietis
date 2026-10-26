import ProjectTimeline from "./ProjectTimeline.jsx";

export default function StationProjects({ projects, onSave }) {
  return (
    <>
      <div className="station-project-list">
        {projects.map((project) => (
          <ProjectTimeline
            key={project.id}
            project={project}
            onSave={onSave}
          />
        ))}
      </div>
      {!projects.length ? (
        <div className="station-empty">
          <h3>暂无符合条件的项目</h3>
          <p>可以切换到全部项目，进入项目详情选择工序和时间段参与。</p>
        </div>
      ) : null}
    </>
  );
}
