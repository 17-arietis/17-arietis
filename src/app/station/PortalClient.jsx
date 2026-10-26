"use client";

import Link from "next/link";
import { ResourcePoster, VideoCard } from "../../components/shared/ResourceCards.jsx";
import { seriesHref } from "../../lib/catalogue.js";
import useResourceEditor from "../../components/station/useResourceEditor.jsx";

// Editing stays on the catalogue; watching has its own route.
export default function PortalClient({
  view,
  series = [],
  canEdit,
  onSaveSeries,
  onSaveVideo,
}) {
  const { edit, editor } = useResourceEditor({ series, onSaveSeries, onSaveVideo });
  const { feature, episodes, term } = view;
  return (
    <>
      {feature && !term ? (
        <section className="station-feature" aria-label="推荐系列">
          <Link className="station-feature-art" href={seriesHref(feature.id)} prefetch={false} aria-label={`查看${feature.name}全部单集`}>
            <ResourcePoster src={feature.poster} eager />
          </Link>
          <div className="station-feature-copy">
            <span className="station-kicker">推荐系列 / FEATURED SERIES</span>
            <h2>{feature.name}</h2>
            {feature.description ? <p>{feature.description}</p> : null}
            <Link className="station-primary" href={seriesHref(feature.id)} prefetch={false}>
              打开这一系列 <span>↗</span>
            </Link>
            <small>共 {feature.episodeCount} 期</small>
            {canEdit ? <button className="station-edit-link" onClick={() => edit("series", feature)}>编辑系列 ↗</button> : null}
          </div>
        </section>
      ) : null}
      <section aria-label={term ? "搜索结果" : "最近更新视频"}>
        <div className="station-section-title">
          <h2>{term ? "搜索结果" : "最近更新"} <small>LATEST RELEASES</small></h2>
          <Link href="/station/series" prefetch={false}>浏览系列 ↗</Link>
        </div>
        {episodes.length ? (
          <div className="station-video-grid">
            {episodes.map((video) => <VideoCard key={video.id} video={video} onEdit={canEdit ? (item) => edit("video", item) : undefined} />)}
          </div>
        ) : <p className="station-empty">{term ? "没有找到匹配的视频，换一个关键词试试。" : "还没有可展示的单集。"}</p>}
      </section>
      {editor}
    </>
  );
}
