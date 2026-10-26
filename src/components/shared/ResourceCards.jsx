"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "antd";
import { seriesHref } from "../../lib/catalogue.js";

const shortDate = (value) =>
  value && !Number.isNaN(new Date(value).getTime())
    ? new Intl.DateTimeFormat("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        timeZone: "Asia/Shanghai",
      }).format(new Date(value))
    : "";

export function ResourcePoster({ src, className = "", eager = false }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  return (
    <div className={"station-cover " + className}>
      {src && !broken ? (
        <img
          src={src}
          alt=""
          loading={eager ? "eager" : "lazy"}
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="station-no-cover">
          <span aria-hidden="true">▧</span>暂无封面
        </span>
      )}
    </div>
  );
}

export function VideoCard({ video, onEdit }) {
  const source = video.hasLocalSource
    ? video.externalUrl
      ? "◉ 本站 · ↗ 外部"
      : "◉ 本站播放"
    : video.externalUrl
      ? "↗ 外部观看"
      : "暂无观看源";
  return (
    <Card
      className="station-resource-card station-episode"
      variant="borderless"
      styles={{ body: { padding: 0 } }}
    >
      <Link
        className="station-video"
        href={"/station/videos/" + encodeURIComponent(video.id)}
        prefetch={false}
      >
        <div className="station-video-image">
          <ResourcePoster src={video.poster} />
          <span className="station-play">▶</span>
          {video.duration ? (
            <span className="station-duration">{video.duration}</span>
          ) : null}
        </div>
        <div className="station-video-meta">
          <span>
            {[video.episode, shortDate(video.publishedAt)]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="station-source">{source}</span>
        </div>
        <h3>{video.title}</h3>
        <p>{(video.tags || []).filter(Boolean).join(" · ")}</p>
      </Link>
      {onEdit ? (
        <button
          className="station-edit-link"
          onClick={() => onEdit(video)}
          aria-label={"编辑" + video.title}
        >
          编辑视频 ↗
        </button>
      ) : null}
    </Card>
  );
}

export function SeriesCard({ series, onEdit }) {
  return (
    <Card
      className="station-resource-card station-series-tile"
      variant="borderless"
      styles={{ body: { padding: 0 } }}
    >
      <Link
        className="station-series-card"
        href={seriesHref(series.id)}
        prefetch={false}
      >
        <ResourcePoster src={series.poster} />
        <div>
          <span>
            {shortDate(series.latestPublishedAt || series.updatedAt)}
            <i>↗</i>
          </span>
          <h3>{series.name}</h3>
          <p>
            {[series.category, "共 " + series.episodeCount + " 期"]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {series.description ? <p className="station-series-description">{series.description}</p> : null}
          {series.tags?.length ? <p className="station-series-tags">{series.tags.join(" · ")}</p> : null}
        </div>
      </Link>
      {onEdit ? (
        <button
          className="station-series-edit"
          aria-label={"编辑" + series.name + "系列"}
          onClick={() => onEdit(series)}
        >
          编辑 ↗
        </button>
      ) : null}
    </Card>
  );
}
