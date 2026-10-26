"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import VideoPlayer from "./VideoPlayer.jsx";
import { ResourcePoster } from "../shared/ResourceCards.jsx";
import { nextEpisode } from "../../lib/playback.js";
import { seriesHref } from "../../lib/catalogue.js";

const ResourceEditor = dynamic(() => import("./team/ResourceEditor.jsx"));
const videoHref = (id) => "/station/videos/" + encodeURIComponent(id);

export default function VideoWatchPage({ video, series, episodes, canEdit, seriesOptions, onSaveVideo }) {
  const router = useRouter();
  const [playback, setPlayback] = useState(null);
  const [loading, setLoading] = useState(video.hasLocalSource);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [wide, setWide] = useState(false);
  const [autoNext, setAutoNext] = useState(true);
  const next = nextEpisode(episodes, video.id);
  const index = episodes.findIndex((episode) => episode.id === video.id);
  const backHref = series ? seriesHref(series.id) : "/station";

  useEffect(() => {
    try { setAutoNext(sessionStorage.getItem("station-auto-next") !== "false"); } catch {}
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setPlayback(null);
    setError("");
    setLoading(video.hasLocalSource);
    if (!video.hasLocalSource) return () => controller.abort();
    async function load() {
      try {
        const response = await fetch("/api/videos/" + encodeURIComponent(video.id) + "/play", {
          credentials: "same-origin", cache: "no-store", signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "暂时无法获取播放地址，请稍后重试。");
        if (!result.url) throw new Error("这期视频尚未配置播放文件。");
        if (!controller.signal.aborted) setPlayback(result);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason.message || "连接失败，请稍后重试。");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [video.id, video.hasLocalSource, video.objectKey, video.subtitleKey, attempt]);

  return (
    <div className="watch-page">
      <Link className="watch-back" href={backHref} prefetch={false}>
        ← {series ? "返回系列" : "返回最近更新"}{series ? <span> / {series.name}</span> : null}
      </Link>
      <div className={"watch-layout" + (wide ? " watch-layout-wide" : "")}>
        <div className="watch-main">
          <VideoPlayer
            key={playback?.url || video.id}
            video={video}
            playback={playback}
            loading={loading}
            error={error}
            onRetry={() => setAttempt((value) => value + 1)}
            onError={setError}
            wide={wide}
            onWide={() => setWide((value) => !value)}
            onEnded={() => { if (autoNext && next?.hasLocalSource) router.push(videoHref(next.id)); }}
          />
          <p className="watch-keyboard">播放器聚焦时：<kbd>空格</kbd> 播放 / 暂停 <kbd>←</kbd><kbd>→</kbd> 跳转 10 秒 <kbd>M</kbd> 静音 <kbd>F</kbd> 全屏</p>
          <section className="watch-details" aria-label="视频信息">
            <div className="watch-kicker"><span>{series?.name || "影像档案"}</span>{playback?.subtitleUrl ? <span className="watch-badge">中文字幕</span> : null}</div>
            <h1>{video.episode ? <span className="watch-episode-label">{video.episode} · </span> : null}{video.title}</h1>
            <div className="watch-meta">
              <span>{new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeZone: "Asia/Shanghai" }).format(new Date(video.publishedAt))} 发布</span>
              {video.duration ? <span>{video.duration}</span> : null}
              {video.tags.map((tag) => <span className="watch-badge" key={tag}>{tag}</span>)}
            </div>
          </section>
          <div className="watch-about">
            {series?.description ? <section><h2>系列简介</h2><p>{series.description}</p></section> : null}
            <div className="watch-actions">
              {video.externalUrl && video.hasLocalSource ? <a href={video.externalUrl} target="_blank" rel="noopener noreferrer">前往外部观看 ↗</a> : null}
              {canEdit ? <ResourceEditor kind="video" item={video} series={seriesOptions} onSave={onSaveVideo} triggerLabel="编辑视频" /> : null}
            </div>
          </div>
        </div>
        <aside className="watch-episodes" aria-label="系列选集">
          <div className="watch-episodes-heading"><h2>{series ? "系列选集" : "当前视频"}</h2><span>{String(episodes.length).padStart(2, "0")} EPISODES</span></div>
          <p className="watch-series-name">{series?.name || "独立影像"}</p>
          <div className="watch-episode-list">
            {episodes.map((episode, episodeIndex) => (
              <Link key={episode.id} href={videoHref(episode.id)} prefetch={false} className={"watch-episode" + (episode.id === video.id ? " is-current" : "")} aria-current={episode.id === video.id ? "page" : undefined}>
                <ResourcePoster src={episode.poster} />
                <div><strong>{episode.episode || String(episodeIndex + 1).padStart(2, "0")} · {episode.title}</strong><small><span>{episode.duration || "时长待更新"}</span><span>{episode.id === video.id ? "当前选集" : !episode.hasLocalSource ? episode.externalUrl ? "外部观看 ↗" : "暂无片源" : ""}</span></small></div>
              </Link>
            ))}
          </div>
          <label className="watch-auto-next"><span>播完自动下一集</span><input type="checkbox" checked={autoNext} disabled={!next?.hasLocalSource} onChange={(event) => { const value = event.target.checked; setAutoNext(value); try { sessionStorage.setItem("station-auto-next", String(value)); } catch {} }} /></label>
          {next && !next.hasLocalSource ? <p className="watch-queue-note">下一集{next.externalUrl ? "需前往外部观看" : "暂无本站片源"}，播放结束后不会自动跳转。</p> : null}
          <div className="watch-next"><span>{index + 1} / {episodes.length}</span>{next ? <Link href={videoHref(next.id)} prefetch={false}>下一集 →</Link> : <span>已经是最后一期</span>}</div>
        </aside>
      </div>
    </div>
  );
}
