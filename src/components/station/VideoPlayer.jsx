"use client";

import { useEffect, useRef, useState } from "react";
import { formatPlaybackTime } from "../../lib/playback.js";

const paths = {
  play: "m9 5 11 7-11 7Z", pause: "M8 5v14M16 5v14",
  volume: "M11 5 6 9H3v6h3l5 4ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14",
  muted: "M11 5 6 9H3v6h3l5 4ZM16 9l6 6m0-6-6 6",
  fullscreen: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  pip: "M3 4h18v16H3ZM12 11h7v7h-7Z", wide: "M3 5h18v14H3Z",
};
function Icon({ name }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export default function VideoPlayer({ video, playback, loading, error, onRetry, onError, onEnded, wide, onWide }) {
  const mediaRef = useRef(null);
  const frameRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [captions, setCaptions] = useState(true);
  const [subtitleError, setSubtitleError] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [pip, setPip] = useState(false);
  const [notice, setNotice] = useState("");
  const hasSubtitles = Boolean(playback?.subtitleUrl) && !subtitleError;
  const usable = Boolean(playback) && !loading && !error;

  useEffect(() => {
    const media = mediaRef.current;
    setPipSupported(Boolean(document.pictureInPictureEnabled && media?.requestPictureInPicture));
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === frameRef.current);
    const enterPip = () => setPip(true);
    const leavePip = () => setPip(false);
    document.addEventListener("fullscreenchange", updateFullscreen);
    media?.addEventListener("enterpictureinpicture", enterPip);
    media?.addEventListener("leavepictureinpicture", leavePip);
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreen);
      media?.removeEventListener("enterpictureinpicture", enterPip);
      media?.removeEventListener("leavepictureinpicture", leavePip);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function togglePlay() {
    const media = mediaRef.current;
    if (!media) return;
    try {
      if (media.paused) await media.play();
      else media.pause();
    } catch (reason) {
      if (reason.name !== "AbortError") setNotice("播放未能开始，请再次点击播放，或重新加载视频。");
    }
  }
  function seek(value) {
    const media = mediaRef.current;
    if (!media || !Number.isFinite(media.duration)) return;
    media.currentTime = Math.max(0, Math.min(media.duration, value));
    setPosition(media.currentTime);
  }
  function toggleMute() {
    const media = mediaRef.current;
    if (media) {
      if (media.muted || media.volume === 0) {
        media.muted = false;
        if (media.volume === 0) media.volume = 0.7;
      } else media.muted = true;
    }
  }
  function changeVolume(value) {
    const media = mediaRef.current;
    if (!media) return;
    media.volume = value;
    media.muted = value === 0;
  }
  function toggleCaptions() {
    const enabled = !captions;
    for (const track of mediaRef.current?.textTracks || []) track.mode = enabled ? "showing" : "hidden";
    setCaptions(enabled);
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (frameRef.current?.requestFullscreen) await frameRef.current.requestFullscreen();
      else if (mediaRef.current?.webkitEnterFullscreen) mediaRef.current.webkitEnterFullscreen();
      else setNotice("当前浏览器不支持全屏，可尝试宽屏模式。");
    } catch { setNotice("暂时无法进入全屏，可尝试宽屏模式。"); }
  }
  async function togglePip() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await mediaRef.current.requestPictureInPicture();
    } catch { setNotice("当前浏览器未允许画中画，可尝试全屏观看。"); }
  }
  function onKeyboard(event) {
    if (!usable || event.altKey || event.ctrlKey || event.metaKey || event.target.closest("input,select,button,a")) return;
    if (event.code === "Space") { event.preventDefault(); togglePlay(); }
    else if (event.code === "ArrowLeft") { event.preventDefault(); seek((mediaRef.current?.currentTime || 0) - 10); }
    else if (event.code === "ArrowRight") { event.preventDefault(); seek((mediaRef.current?.currentTime || 0) + 10); }
    else if (event.code === "KeyM") { event.preventDefault(); toggleMute(); }
    else if (event.code === "KeyF") { event.preventDefault(); toggleFullscreen(); }
  }

  return (
    <section className="watch-player" ref={frameRef} tabIndex={0} onKeyDown={onKeyboard} aria-label="视频播放器，空格播放暂停，左右键跳转，M 静音，F 全屏">
      <div className="watch-screen">
        {usable ? (
          <>
            <video
              ref={mediaRef}
              src={playback.url}
              poster={video.poster || undefined}
              autoPlay
              playsInline
              preload="metadata"
              crossOrigin={playback.subtitleUrl ? "anonymous" : undefined}
              aria-label={video.title}
              onClick={() => { togglePlay(); frameRef.current?.focus({ preventScroll: true }); }}
              onLoadedMetadata={(event) => {
                const media = event.currentTarget;
                setDuration(Number.isFinite(media.duration) ? media.duration : 0);
                setReady(true);
                media.volume = volume;
                media.playbackRate = speed;
              }}
              onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
              onCanPlay={() => setWaiting(false)}
              onWaiting={() => setWaiting(true)}
              onPlaying={() => { setPlaying(true); setWaiting(false); }}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
              onVolumeChange={(event) => { setVolume(event.currentTarget.volume); setMuted(event.currentTarget.muted); }}
              onRateChange={(event) => setSpeed(event.currentTarget.playbackRate)}
              onEnded={() => { setPlaying(false); onEnded?.(); }}
              onError={() => onError("视频加载失败，请重新获取播放地址后重试。")}
            >
              {playback.subtitleUrl ? <track kind="subtitles" src={playback.subtitleUrl} srcLang="zh" label="简体中文" default onLoad={(event) => { event.currentTarget.track.mode = captions ? "showing" : "hidden"; }} onError={() => { setSubtitleError(true); setNotice("字幕加载失败，视频仍可继续观看。"); }} /> : null}
              你的浏览器暂不支持视频播放。
            </video>
            {waiting ? <div className="watch-buffering" role="status"><span className="watch-spinner" /><span>正在缓冲…</span></div> : !playing ? <button className="watch-play-large" onClick={() => { togglePlay(); frameRef.current?.focus({ preventScroll: true }); }} aria-label="播放视频"><Icon name="play" /></button> : null}
          </>
        ) : (
          <div className="watch-playback-state">
            <span className="watch-state-symbol" aria-hidden="true">✧</span>
            {loading ? <><span className="watch-spinner" /><p role="status">正在连接影像…</p></> : error ? <><h2>影像暂未抵达</h2><p role="alert">{error}</p><button className="watch-state-action" onClick={onRetry}>重新加载</button></> : video.externalUrl ? <><h2>这期故事，在另一边继续</h2><p>此视频由外部平台提供。</p><a className="watch-state-action" href={video.externalUrl} target="_blank" rel="noopener noreferrer">前往外部观看 ↗</a></> : <><h2>影像正在准备中</h2><p>这期视频还没有观看来源，请稍后再来。</p></>}
          </div>
        )}
      </div>
      <div className="watch-controls">
        <input className="watch-seek" type="range" min={0} max={duration || 1} step={0.1} value={Math.min(position, duration)} disabled={!usable || !ready || !duration} aria-label="播放进度" aria-valuetext={`${formatPlaybackTime(position)} / ${formatPlaybackTime(duration)}`} onChange={(event) => seek(Number(event.target.value))} />
        <div className="watch-control-row">
          <button disabled={!usable || !ready} onClick={togglePlay} aria-label={playing ? "暂停" : "播放"} title="播放 / 暂停（空格）"><Icon name={playing ? "pause" : "play"} /></button>
          <button disabled={!usable || !ready || !duration} onClick={() => seek(position - 10)} aria-label="后退10秒" title="后退 10 秒">−10</button>
          <button disabled={!usable || !ready || !duration} onClick={() => seek(position + 10)} aria-label="前进10秒" title="前进 10 秒">+10</button>
          <span className="watch-time">{formatPlaybackTime(position)} <span>/ {formatPlaybackTime(duration)}</span></span>
          <span className="watch-control-spacer" />
          <button disabled={!usable} onClick={toggleMute} aria-label={muted || volume === 0 ? "取消静音" : "静音"} title="静音（M）"><Icon name={muted || volume === 0 ? "muted" : "volume"} /></button>
          <input className="watch-volume" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} disabled={!usable} onChange={(event) => changeVolume(Number(event.target.value))} aria-label="音量" />
          <select value={speed} disabled={!usable} aria-label="播放速度" onChange={(event) => { if (mediaRef.current) mediaRef.current.playbackRate = Number(event.target.value); }}>
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => <option value={rate} key={rate}>{rate}×</option>)}
          </select>
          <button disabled={!usable || !hasSubtitles} onClick={toggleCaptions} aria-pressed={hasSubtitles && captions} aria-label="字幕" title={hasSubtitles ? "字幕开关" : "暂无可用字幕"}>CC</button>
          {pipSupported ? <button disabled={!usable || !ready} onClick={togglePip} aria-label={pip ? "退出画中画" : "画中画"} title="画中画"><Icon name="pip" /></button> : null}
          <button className="watch-wide-control" onClick={onWide} aria-pressed={wide} aria-label={wide ? "退出宽屏模式" : "宽屏模式"} title="宽屏模式"><Icon name="wide" /></button>
          <button className="watch-fullscreen-control" onClick={toggleFullscreen} aria-label={fullscreen ? "退出全屏" : "全屏"} title="全屏（F）"><Icon name="fullscreen" /></button>
        </div>
      </div>
      <p className="watch-player-notice" role="status" aria-live="polite">{notice}</p>
    </section>
  );
}
