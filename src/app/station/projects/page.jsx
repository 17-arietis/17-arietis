import Link from "next/link";
import { requirePageRole } from "@/server/auth/auth.js";
import { stationSummary } from "@/server/station.js";
import { listProjects } from "@/server/services/projects.js";
import { projectStatusNames } from "@/lib/workflow.js";
import StationShell from "../../../components/station/shell/StationShell.jsx";
import StationProjects from "../../../components/station/team/StationProjects.jsx";
import ProjectEditor from "../../../components/station/team/ProjectEditor.jsx";
import ProjectScopeFilter from "../../../components/station/team/ProjectScopeFilter.jsx";
import {
  logoutAction,
  searchVideos,
  saveProject,
} from "../actions.js";
import "../../../components/station/team/projects.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }) {
  const user = await requirePageRole("member");
  const params = await searchParams;
  const scope = ["participating", "published"].includes(params.scope)
    ? params.scope
    : "all";
  const status =
    typeof params.status === "string" &&
    Object.hasOwn(projectStatusNames, params.status)
      ? params.status
      : "";
  const page = /^[1-9]\d{0,4}$/.test(params.page || "")
    ? Number(params.page)
    : 1;
  const pageSize = 12;
  const [summary, rows] = await Promise.all([
    stationSummary(user),
    listProjects(user, { scope, status, page, pageSize }),
  ]);
  const projects = rows.slice(0, pageSize);
  const href = (nextScope, nextPage = 1) =>
    `/station/projects?${new URLSearchParams({ scope: nextScope, ...(status ? { status } : {}), page: String(nextPage) })}`;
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
        </div>
        <div className="page-heading-right">
          <ProjectEditor onSave={saveProject} />
        </div>
      </div>
      <div className="workflow-filters">
        <ProjectScopeFilter scope={scope} status={status} />
        <form action="/station/projects">
          <input type="hidden" name="scope" value={scope} />
          <label htmlFor="project-status-filter">项目状态</label>
          <select
            key={status}
            id="project-status-filter"
            name="status"
            defaultValue={status}
          >
            <option value="">全部状态</option>
            {Object.entries(projectStatusNames).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button className="text-button" type="submit">
            筛选
          </button>
        </form>
      </div>
      <StationProjects
        projects={projects}
        onSave={saveProject}
      />
      <nav className="workflow-pagination" aria-label="项目分页">
        {page > 1 ? <Link href={href(scope, page - 1)}>← 上一页</Link> : null}
        <span>第 {page} 页</span>
        {rows.length > pageSize ? (
          <Link href={href(scope, page + 1)}>下一页 →</Link>
        ) : null}
      </nav>
    </StationShell>
  );
}
