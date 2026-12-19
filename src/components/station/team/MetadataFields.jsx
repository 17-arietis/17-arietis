"use client";
import { useEffect, useRef, useState } from "react";
import { ResourcePoster } from "../../shared/ResourceCards.jsx";
import { posterFileTypes, posterFileError } from "@/lib/files/rules.js";
function Tags({ form, change }) {
  return (
    <label>
      标签
      <input
        value={
          Array.isArray(form.tags) ? form.tags.join("、") : form.tags || ""
        }
        onChange={(e) => change("tags", e.target.value)}
        maxLength={820}
        placeholder="简日双语、1080P"
      />
      <small>用顿号或逗号分隔。</small>
    </label>
  );
}
function Poster({ form, change }) {
  const input = useRef(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function selectPoster(event) {
    const { files } = event.currentTarget;
    const file = files[0];
    const error = file ? posterFileError(file) : "";
    event.currentTarget.setCustomValidity(error);
    setError(error);
    setPreview(file && !error ? URL.createObjectURL(file) : "");
  }

  function clearSelection() {
    input.current.value = "";
    input.current.setCustomValidity("");
    setError("");
    setPreview("");
  }

  const src = preview || form.poster;
  return (
    <div className="station-poster-field">
      <label>
        封面图片
        <input
          ref={input}
          type="file"
          name="posterFile"
          accept={posterFileTypes.join(",")}
          onChange={selectPoster}
        />
        <small>支持 JPG、PNG、WebP、GIF，最大 2 MiB。</small>
      </label>
      {error ? (
        <p className="inline-error" role="alert">{error}</p>
      ) : null}
      {src ? (
        <ResourcePoster src={src} className="station-poster-preview" />
      ) : null}
      {preview || error ? (
        <button
          type="button"
          className="button button-muted"
          onClick={clearSelection}
        >
          取消选图
        </button>
      ) : form.poster ? (
        <button
          type="button"
          className="button button-muted"
          onClick={() => change("poster", "")}
        >
          移除封面
        </button>
      ) : null}
    </div>
  );
}
export function SeriesFields({ form, change }) {
  return (
    <>
      <label>
        系列简介
        <textarea
          value={form.description || ""}
          onChange={(e) => change("description", e.target.value)}
          maxLength={3000}
          rows={3}
        />
      </label>
      <label>
        内容分类
        <input
          value={form.category || ""}
          onChange={(e) => change("category", e.target.value)}
          maxLength={200}
        />
      </label>
      <Poster form={form} change={change} />
      <Tags form={form} change={change} />
      <label>
        排列顺序
        <input
          type="number"
          step="1"
          min="-100000"
          max="100000"
          value={form.sortOrder ?? 0}
          onChange={(e) => change("sortOrder", Number(e.target.value))}
        />
        <small>数字越小越靠前。</small>
      </label>
    </>
  );
}
export function VideoFields({ form, change, series }) {
  return (
    <>
      <label>
        所属系列
        <select
          value={form.seriesId || ""}
          onChange={(e) => change("seriesId", e.target.value)}
        >
          <option value="">独立视频</option>
          {series.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="form-columns station-two-columns">
        <label>
          集数 / 版本
          <input
            value={form.episode || ""}
            onChange={(e) => change("episode", e.target.value)}
            maxLength={200}
            placeholder="EP.01 / 特别篇"
          />
        </label>
        <label>
          时长
          <input
            value={form.duration || ""}
            onChange={(e) => change("duration", e.target.value)}
            maxLength={40}
            placeholder="24:00"
          />
        </label>
      </div>
      <label>
        发布时间（UTC）
        <input
          type="datetime-local"
          required
          value={(form.publishedAt || "").slice(0, 16)}
          onChange={(e) =>
            change("publishedAt", e.target.value ? `${e.target.value}Z` : "")
          }
        />
      </label>
      <Poster form={form} change={change} />
      <Tags form={form} change={change} />
      {form.canEditSource !== false ? <>
      <label>
        本站视频文件路径
        <input
          value={form.objectKey || ""}
          onChange={(e) => change("objectKey", e.target.value)}
          maxLength={500}
          placeholder="videos/example.mp4"
        />
        <small>填写私有存储桶内的路径；外部视频可留空。</small>
      </label>
      <label>
        字幕文件路径
        <input
          value={form.subtitleKey || ""}
          onChange={(e) => change("subtitleKey", e.target.value)}
          maxLength={500}
          placeholder="subtitles/example.zh.vtt"
        />
        <small>播放器字幕使用 WebVTT（.vtt）格式。</small>
      </label>
      </> : <p>如需更换视频，请返回压制任务上传新版本。</p>}
      <label>
        外部观看链接
        <input
          type="url"
          value={form.externalUrl || ""}
          onChange={(e) => change("externalUrl", e.target.value)}
          maxLength={2000}
          placeholder="https://…"
        />
        <small>可与本站视频同时配置，也可只填写外部链接。</small>
      </label>
    </>
  );
}
