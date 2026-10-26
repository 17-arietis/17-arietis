"use client";

import Link from "next/link";
import { ResourcePoster, VideoCard } from "../shared/ResourceCards.jsx";
import useResourceEditor from "./useResourceEditor.jsx";

export default function SeriesDetail({ view, series, canEdit, onSaveSeries, onSaveVideo }) {
  const { current, episodes, oldest, sortHref, term } = view;
  const { edit, editor } = useResourceEditor({ series, onSaveSeries, onSaveVideo });
  return (
    <>
      <Link href="/station/series" className="station-back" prefetch={false}>← 返回全部系列</Link>
      <div className="station-series-hero">
        <ResourcePoster src={current.poster} />
        <div>
          <h1>{current.name}</h1>
          {current.description ? <p>{current.description}</p> : null}
          <span className="station-muted">{[current.category, `共 ${current.episodeCount} 期`].filter(Boolean).join(" · ")}</span>
          {current.tags.length ? <p className="station-tags">{current.tags.join(" · ")}</p> : null}
          {canEdit ? <button className="station-edit-link" onClick={() => edit("series", current)}>编辑系列 ↗</button> : null}
        </div>
      </div>
      <section aria-label="全部单集">
        <div className="station-section-title">
          <h2>{term ? "搜索结果" : "全部单集"} <small>EPISODES</small></h2>
          <Link href={sortHref} prefetch={false}>{oldest ? "最早优先" : "最新优先"} ↓</Link>
        </div>
        {episodes.length ? (
          <div className="station-video-grid">
            {episodes.map((video) => <VideoCard key={video.id} video={video} onEdit={canEdit ? (item) => edit("video", item) : undefined} />)}
          </div>
        ) : <p className="station-empty">{term ? "没有找到匹配的视频。" : "还没有可展示的单集。"}</p>}
      </section>
      {editor}
    </>
  );
}
