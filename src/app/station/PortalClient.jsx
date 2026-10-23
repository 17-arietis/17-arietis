"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import StationLibrary from "../../components/station/StationLibrary.jsx";

const VideoPlayer = dynamic(
  () => import("../../components/station/VideoPlayer.jsx"),
);
const ResourceEditor = dynamic(
  () => import("../../components/station/team/ResourceEditor.jsx"),
);

// Browser requests and cross-dialog state live at the route boundary.
export default function PortalClient({
  view,
  series = [],
  canEdit,
  onSaveSeries,
  onSaveVideo,
}) {
  const [video, setVideo] = useState(null);
  const [playback, setPlayback] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const requestId = useRef(0);
  const focusReturn = useRef(null);
  useEffect(
    () => () => {
      requestId.current++;
    },
    [],
  );

  async function play(item) {
    if (!video) focusReturn.current = document.activeElement;
    const request = ++requestId.current;
    setVideo(item);
    setPlayback(null);
    setError("");
    setLoading(Boolean(item.hasLocalSource));
    if (!item.hasLocalSource) {
      if (!item.externalUrl) setError("这期视频尚未配置观看来源。");
      return;
    }
    try {
      const response = await fetch(
        "/api/videos/" + encodeURIComponent(item.id) + "/play",
        {
          credentials: "same-origin",
          cache: "no-store",
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error || "暂时无法获取播放地址，请稍后重试。");
      if (!result.url)
        throw new Error("这部作品尚未配置视频文件，请等待管理员上传。");
      if (request === requestId.current) setPlayback(result);
    } catch (reason) {
      if (request === requestId.current) setError(reason.message);
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }
  function closePlayer() {
    requestId.current++;
    setVideo(null);
    setPlayback(null);
    setLoading(false);
  }
  function edit(kind, item) {
    if (!video) focusReturn.current = document.activeElement;
    setEditor({ kind, item, open: true });
    closePlayer();
  }
  function restoreFocus() {
    if (focusReturn.current?.isConnected) focusReturn.current.focus();
  }
  return (
    <>
      <StationLibrary
        view={view}
        onPlay={play}
        onEditSeries={canEdit ? (item) => edit("series", item) : undefined}
        onEditVideo={canEdit ? (item) => edit("video", item) : undefined}
      />
      <VideoPlayer
        video={video}
        playback={playback}
        loading={loading}
        error={error}
        onClose={closePlayer}
        onRetry={() => play(video)}
        onError={setError}
        onEdit={canEdit ? (item) => edit("video", item) : undefined}
        afterClose={editor ? undefined : restoreFocus}
      />
      {editor ? (
        <ResourceEditor
          key={editor.kind + "-" + editor.item.id}
          kind={editor.kind}
          item={editor.item}
          series={series}
          open={editor.open}
          onSave={editor.kind === "series" ? onSaveSeries : onSaveVideo}
          onClose={() => setEditor((current) => ({ ...current, open: false }))}
          afterClose={() => {
            setEditor(null);
            restoreFocus();
          }}
        />
      ) : null}
    </>
  );
}
