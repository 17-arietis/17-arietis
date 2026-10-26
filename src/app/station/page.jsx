import Link from "next/link";
import { requirePageRole } from "@/server/auth/auth.js";
import { catalogueView } from "../../lib/catalogue.js";
import { stationSummary } from "@/server/station.js";
import { projectPreview } from "@/server/services/projects.js";
import { listSeries } from "@/server/services/series.js";
import { listVideos } from "@/server/services/videos.js";
import StationShell from "../../components/station/shell/StationShell.jsx";
import ResourceEditor from "../../components/station/team/ResourceEditor.jsx";
import PortalClient from "./PortalClient.jsx";
import {
  logoutAction,
  searchVideos,
  saveSeries,
  saveVideo,
} from "./actions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }) {
  const user = await requirePageRole("user");
  const [params, summary, videos, series, projects] = await Promise.all([
    searchParams,
    stationSummary(user),
    listVideos(user),
    listSeries(user),
    projectPreview(user),
  ]);
  const view = catalogueView(videos, series, "overview", params);
  const canEdit = user.role === "admin";
  const seriesOptions = canEdit
    ? series.map(({ id, name }) => ({ id, name }))
    : [];
  return (
    <StationShell
      user={user}
      section="overview"
      summary={summary}
      query={view.query}
      onLogout={logoutAction}
      onSearch={searchVideos}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR LITTLE CULTURAL HIDEOUT</p>
          <h1>今天，也来划会儿水。</h1>
          <p className="heading-description">
            新的故事已经准备好了，找一个舒服的位置坐下吧。
          </p>
        </div>
        <div className="page-heading-right">
          {canEdit ? (
            <>
              <ResourceEditor
                kind="series"
                onSave={saveSeries}
                triggerLabel="＋ 新建系列"
              />
              <ResourceEditor
                kind="video"
                series={seriesOptions}
                onSave={saveVideo}
                triggerLabel="＋ 发布视频"
              />
            </>
          ) : null}
          <span className="station-code">
            EST. 2026 <span>·</span> 17 ARI
          </span>
        </div>
      </div>
      <PortalClient
        view={view}
        series={seriesOptions}
        canEdit={canEdit}
        onSaveSeries={saveSeries}
        onSaveVideo={saveVideo}
      />
      {["member", "admin"].includes(user.role) ? (
        <section className="project-preview">
          <div className="section-title-row">
            <h2>
              正在点亮<span>IN PROGRESS</span>
            </h2>
            <Link
              prefetch={false}
              href="/station/projects"
              className="text-button"
            >
              前往制作工坊 <span>↗</span>
            </Link>
          </div>
          {projects.length ? (
            <div className="project-preview-grid">
              {projects.map((project) => (
                <Link
                  prefetch={false}
                  href={`/station/projects/${project.id}`}
                  key={project.id}
                  className="project-preview-card"
                >
                  <span className="project-icon">✳</span>
                  <span className="project-preview-title">
                    <strong>{project.title}</strong>
                    <small>
                      {project.doneTaskCount}/{project.taskCount} 任务完成
                      <span>·</span>进行中
                    </small>
                  </span>
                  <span className="project-preview-progress">
                    <strong>
                      {project.progress}
                      <small>%</small>
                    </strong>
                    <span className="progress-track">
                      <span style={{ width: project.progress + "%" }} />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="quiet-empty">
              此刻没有进行中的项目，下一束光正在酝酿。
            </p>
          )}
        </section>
      ) : null}
    </StationShell>
  );
}
