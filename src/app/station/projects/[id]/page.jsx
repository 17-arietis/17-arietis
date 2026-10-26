import { notFound } from "next/navigation";
import { requirePageRole } from "@/server/auth/auth.js";
import { stationSummary } from "@/server/station.js";
import { getProject } from "@/server/services/projects.js";
import StationShell from "../../../../components/station/shell/StationShell.jsx";
import ProjectDetail from "../../../../components/station/team/ProjectDetail.jsx";
import {
  logoutAction,
  searchVideos,
  saveProject,
  participateInProject,
  saveTask,
  setTaskStatus,
} from "../../actions.js";
import "../../../../components/station/team/projects.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ params }) {
  const user = await requirePageRole("member");
  const { id } = await params;
  let summary, project;
  try {
    [summary, project] = await Promise.all([
      stationSummary(user),
      getProject(user, id),
    ]);
  } catch (error) {
    if ([400, 404].includes(error.status)) notFound();
    throw error;
  }
  return (
    <StationShell
      user={user}
      section="projects"
      summary={summary}
      onLogout={logoutAction}
      onSearch={searchVideos}
    >
      <ProjectDetail
        project={project}
        onSave={saveProject}
        onJoin={participateInProject}
        onStatus={setTaskStatus}
        onSaveTask={saveTask}
      />
    </StationShell>
  );
}
