import { requirePageRole } from "../../../lib/session.js";
import { stationSummary } from "../../../lib/station.js";
import { listProjects } from "../../../../server/resources.js";
import StationShell from "../../../components/station/shell/StationShell.jsx";
import StationProjects from "../../../components/station/team/StationProjects.jsx";
import ProjectEditor from "../../../components/station/team/ProjectEditor.jsx";
import { logoutAction, searchVideos, saveProject } from "../actions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page() {
  const user = await requirePageRole("member");
  const [summary, projects] = await Promise.all([
    stationSummary(user),
    listProjects(user),
  ]);
  return (
    <StationShell
      user={user}
      section="projects"
      summary={summary}
      onLogout={logoutAction}
      onSearch={searchVideos}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORK IN PROGRESS</p>
          <h1>制作工坊</h1>
          <p className="heading-description">让每一份热爱，都有清晰的进度。</p>
        </div>
        <div className="page-heading-right">
          <ProjectEditor onSave={saveProject} />
        </div>
      </div>
      <StationProjects projects={projects} onSave={saveProject} />
    </StationShell>
  );
}
