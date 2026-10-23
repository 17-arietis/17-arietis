"use client";

import { Modal } from "antd";

export default function VideoPlayer({
  video,
  playback,
  loading,
  error,
  onClose,
  onRetry,
  onError,
  onEdit,
  afterClose,
}) {
  return (
    <Modal
      open={Boolean(video)}
      title={video?.title}
      footer={null}
      onCancel={onClose}
      afterClose={afterClose}
      focusable={{ trap: true, focusTriggerAfterClose: false }}
      destroyOnHidden
      width={980}
      className="station-dialog station-player-dialog"
    >
      {video ? (
        <>
          <div className="player-screen">
            {loading ? (
              <div className="loading-state">
                <span className="loading-orbit" />
                <p>正在连接影像…</p>
              </div>
            ) : error ? (
              <div className="empty-state" role="alert">
                <span>✧</span>
                <h3>影像暂未抵达</h3>
                <p>{error}</p>
                <button className="button button-muted" onClick={onRetry}>
                  重新加载
                </button>
              </div>
            ) : playback ? (
              <video
                key={playback.url}
                src={playback.url}
                controls
                autoPlay
                playsInline
                preload="metadata"
                crossOrigin={playback.subtitleUrl ? "anonymous" : undefined}
                onError={() =>
                  onError(
                    "视频加载失败，请检查文件是否已上传，或重新获取播放地址。",
                  )
                }
              >
                {playback.subtitleUrl ? (
                  <track
                    kind="subtitles"
                    src={playback.subtitleUrl}
                    srcLang="zh"
                    label="简体中文"
                    default
                  />
                ) : null}
                你的浏览器暂不支持视频播放。
              </video>
            ) : video.externalUrl ? (
              <a
                className="button button-primary"
                href={video.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                前往外部观看 ↗
              </a>
            ) : null}
          </div>
          <div className="player-details">
            <span>
              {[video.episode, video.duration].filter(Boolean).join(" · ")}
            </span>
            {video.externalUrl && video.hasLocalSource ? (
              <a
                className="button button-muted station-external-link"
                href={video.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                也可前往外部观看 ↗
              </a>
            ) : null}
            <p>{(video.tags || []).join(" · ")}</p>
            {onEdit ? (
              <button
                className="button button-muted"
                onClick={() => onEdit(video)}
              >
                配置视频文件 ↗
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </Modal>
  );
}
