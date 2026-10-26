import { notFound } from "next/navigation";
import { requirePageRole } from "@/server/auth/auth.js";
import { stationSummary } from "@/server/station.js";
import { getVideoPage } from "@/server/services/videos.js";
import { listSeries } from "@/server/services/series.js";
import StationShell from "../../../../components/station/shell/StationShell.jsx";
import VideoWatchPage from "../../../../components/station/VideoWatchPage.jsx";
import { logoutAction, searchVideos, saveVideo } from "../../actions.js";
import "../../../../components/station/video-watch.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "视频播放 · 划水观测站" };

export default async function Page({ params }) {
  const user = await requirePageRole("user");
  const { id } = await params;
  let detail, summary, series;
  try {
    [detail, summary, series] = await Promise.all([
      getVideoPage(user, id),
      stationSummary(user),
      user.role === "admin" ? listSeries(user) : [],
    ]);
  } catch (error) {
    if ([400, 404].includes(error.status)) notFound();
    throw error;
  }
  return (
    <StationShell
      user={user}
      section="series"
      summary={summary}
      onLogout={logoutAction}
      onSearch={searchVideos}
    >
      <VideoWatchPage
        key={detail.video.id}
        {...detail}
        canEdit={user.role === "admin"}
        seriesOptions={series.map(({ id, name }) => ({ id, name }))}
        onSaveVideo={saveVideo}
      />
    </StationShell>
  );
}
