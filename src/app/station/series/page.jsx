import { redirect } from "next/navigation";
import { requirePageRole } from "@/server/auth/auth.js";
import { catalogueView, seriesHref } from "../../../lib/catalogue.js";
import { stationSummary } from "@/server/station.js";
import { listSeries } from "@/server/services/series.js";
import StationShell from "../../../components/station/shell/StationShell.jsx";
import ResourceEditor from "../../../components/station/team/ResourceEditor.jsx";
import SeriesCollection from "../../../components/station/SeriesCollection.jsx";
import { logoutAction, searchSeries, saveSeries } from "../actions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }) {
  const user = await requirePageRole("user");
  const [params, summary, series] = await Promise.all([
    searchParams, stationSummary(user), listSeries(user),
  ]);
  const view = catalogueView([], series, "series", params);
  if (view.selected) {
    const query = new URLSearchParams();
    if (view.query) query.set("q", view.query);
    if (view.oldest) query.set("order", "oldest");
    redirect(seriesHref(view.current?.id || view.selected) + (query.size ? `?${query}` : ""));
  }
  const canEdit = user.role === "admin";
  return (
    <StationShell user={user} section="series" summary={summary} query={view.query} onLogout={logoutAction} onSearch={searchSeries} searchPlaceholder="搜索系列…">
      <div className="page-heading">
        <div>
          <p className="eyebrow">OUR SERIES COLLECTION</p>
          <h1>系列</h1>
          <p className="heading-description">按系列慢慢看，找到你喜欢的故事。</p>
        </div>
        {canEdit ? <div className="page-heading-right"><ResourceEditor kind="series" onSave={saveSeries} triggerLabel="＋ 新建系列" /></div> : null}
      </div>
      <SeriesCollection groups={view.groups} term={view.term} canEdit={canEdit} onSaveSeries={saveSeries} />
    </StationShell>
  );
}
