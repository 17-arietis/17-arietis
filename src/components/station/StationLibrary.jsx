"use client";

import Link from "next/link";
import {
  ResourcePoster,
  SeriesCard,
  VideoCard,
} from "../shared/ResourceCards.jsx";

const seriesHref = (id) => "/station/videos?series=" + encodeURIComponent(id);

export default function StationLibrary({
  view,
  onPlay,
  onEditSeries,
  onEditVideo,
}) {
  const {
    selected,
    oldest,
    term,
    groups,
    current,
    episodes,
    feature,
    overview,
    sortHref,
  } = view;
  return (
    <>
      {overview && feature && !term ? (
        <section className="station-feature" aria-label="推荐系列">
          <Link
            className="station-feature-art"
            href={seriesHref(feature.id)}
            prefetch={false}
            aria-label={`查看${feature.name}全部单集`}
          >
            <ResourcePoster src={feature.poster} eager />
          </Link>
          <div className="station-feature-copy">
            <span className="station-kicker">SERIES / 17-ARIETIS</span>
            <h2>{feature.name}</h2>
            {feature.description ? <p>{feature.description}</p> : null}
            <Link
              className="station-primary"
              href={seriesHref(feature.id)}
              prefetch={false}
            >
              打开这一系列 <span>↗</span>
            </Link>
            <small>
              {[`共 ${feature.episodeCount} 期`].filter(Boolean).join(" · ")}
            </small>
          </div>
        </section>
      ) : null}
      {selected ? (
        <>
          <Link
            href="/station/videos"
            className="station-back station-back"
            prefetch={false}
          >
            ← 返回全部系列
          </Link>
          {current ? (
            <div className="station-series-hero">
              <ResourcePoster src={current.poster} />
              <div>
                <h2>{current.name}</h2>
                {current.description ? <p>{current.description}</p> : null}
                <span className="station-muted">
                  {[current.category, `共 ${current.episodeCount} 期`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {current.tags.length ? (
                  <p className="station-tags">{current.tags.join(" · ")}</p>
                ) : null}
                {onEditSeries ? (
                  <button
                    className="station-edit-link"
                    onClick={() => onEditSeries(current)}
                  >
                    编辑系列 ↗
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="station-empty">
              <h2>还没有这个系列</h2>
              <p>可以返回系列列表，看看其他作品。</p>
            </div>
          )}
        </>
      ) : (
        <section aria-label="系列">
          <div className="station-section-title">
            <h2>
              按系列慢慢看 <small>SERIES</small>
            </h2>
            <span>全部 {groups.length} 个系列</span>
          </div>
          {groups.length ? (
            <div className="station-series-grid">
              {groups.map((item) => (
                <SeriesCard key={item.id} series={item} onEdit={onEditSeries} />
              ))}
            </div>
          ) : (
            <div className="station-empty">
              <h3>{term ? "没有找到匹配的系列" : "新的系列正在准备中"}</h3>
              <p>
                {term
                  ? "换一个名称或关键词试试。"
                  : "新系列发布后，会在这里与你相遇。"}
              </p>
            </div>
          )}
        </section>
      )}
      <section
        aria-label={selected ? "全部单集" : overview ? "最新更新" : "全部视频"}
      >
        <div className="station-section-title">
          <h2>
            {selected
              ? "全部单集"
              : term
                ? "搜索结果"
                : overview
                  ? "最新更新"
                  : "全部视频"}{" "}
            <small>{selected ? "EPISODES" : "LATEST RELEASES"}</small>
          </h2>
          {overview ? (
            <Link href="/station/videos" prefetch={false}>
              查看全部 ↗
            </Link>
          ) : (
            <Link href={sortHref} prefetch={false}>
              {oldest ? "最早优先" : "最新优先"} ↓
            </Link>
          )}
        </div>
        {episodes.length ? (
          <div className="station-video-grid">
            {episodes.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                onPlay={onPlay}
                onEdit={onEditVideo}
              />
            ))}
          </div>
        ) : (
          <p className="station-empty">还没有可展示的单集。</p>
        )}
      </section>
    </>
  );
}
