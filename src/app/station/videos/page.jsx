import { requirePageRole } from "@/server/auth/auth.js";
import { catalogueView } from "../../../lib/catalogue.js";
import { stationSummary } from "@/server/station.js";
import { listSeries } from "@/server/services/series.js";
import { listVideos } from "@/server/services/videos.js";
import StationShell from "../../../components/station/shell/StationShell.jsx";
import ResourceEditor from "../../../components/station/team/ResourceEditor.jsx";
import PortalClient from "../PortalClient.jsx";
import {
  logoutAction,
  searchVideos,
  saveSeries,
  saveVideo,
} from "../actions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }) {
  const user = await requirePageRole("user");
  const [params, summary, videos, series] = await Promise.all([
    searchParams,
    stationSummary(user),
    listVideos(user),
    listSeries(user),
  ]);
  const view = catalogueView(videos, series, "videos", params);
  const canEdit = user.role === "admin";
  const seriesOptions = canEdit
    ? series.map(({ id, name }) => ({ id, name }))
    : [];
  return (
    <StationShell
      user={user}
      section="videos"
      summary={summary}
      query={view.query}
      onLogout={logoutAction}
      onSearch={searchVideos}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">OUR SERIES COLLECTION</p>
          <h1>系列</h1>
          <p className="heading-description">
            按系列慢慢看，找到你喜欢的故事。
          </p>
        </div>
        {canEdit ? (
          <div className="page-heading-right">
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
          </div>
        ) : null}
      </div>
      <PortalClient
        key={view.query + "|" + view.selected + "|" + view.oldest}
        view={view}
        series={seriesOptions}
        canEdit={canEdit}
        onSaveSeries={saveSeries}
        onSaveVideo={saveVideo}
      />
    </StationShell>
  );
}
