import { notFound } from "next/navigation";
import { requirePageRole } from "@/server/auth/auth.js";
import { catalogueView } from "../../../../lib/catalogue.js";
import { stationSummary } from "@/server/station.js";
import { listSeries } from "@/server/services/series.js";
import { listVideos } from "@/server/services/videos.js";
import StationShell from "../../../../components/station/shell/StationShell.jsx";
import ResourceEditor from "../../../../components/station/team/ResourceEditor.jsx";
import SeriesDetail from "../../../../components/station/SeriesDetail.jsx";
import { logoutAction, searchVideos, saveSeries, saveVideo } from "../../actions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ params, searchParams }) {
  const user = await requirePageRole("user");
  const [{ id }, query, summary, videos, series] = await Promise.all([
    params, searchParams, stationSummary(user), listVideos(user), listSeries(user),
  ]);
  const view = catalogueView(videos, series, "series", { ...query, series: id });
  if (!view.current) notFound();
  const canEdit = user.role === "admin";
  const seriesOptions = canEdit ? series.map(({ id, name }) => ({ id, name })) : [];
  return (
    <StationShell user={user} section="series" summary={summary} query={view.query} onLogout={logoutAction} onSearch={searchVideos}>
      {canEdit ? <div className="page-heading-right"><ResourceEditor kind="video" series={seriesOptions} onSave={saveVideo} triggerLabel="＋ 发布视频" /></div> : null}
      <SeriesDetail key={view.current.id} view={view} series={seriesOptions} canEdit={canEdit} onSaveSeries={saveSeries} onSaveVideo={saveVideo} />
    </StationShell>
  );
}
