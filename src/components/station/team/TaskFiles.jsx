"use client";

import { startTransition, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Button, Progress } from "antd";
import {
  beginTaskTextUpload,
  finishTaskTextUpload,
  beginTaskVideoUpload,
  finishTaskVideoUpload,
  getTaskDownload,
} from "@/app/station/actions.js";
import { taskFileTypes, validateTaskFile } from "@/lib/task-files.js";

const SubtitleDiff = dynamic(() => import("./SubtitleDiff.jsx"));

export default function TaskFiles({ task, onBusy }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [diffOpen, setDiffOpen] = useState(false);
  const lock = useRef(false);
  const rule = taskFileTypes[task.stage];
  async function uploadText(file) {
    await uploadFile(file, beginTaskTextUpload, finishTaskTextUpload);
    setNotice("文本 / 字幕成果已上传。");
  }
  async function uploadVideo(file) {
    await uploadFile(file, beginTaskVideoUpload, finishTaskVideoUpload);
    setNotice("视频已上传，任务成果和视频展示页已同步更新。");
  }
  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || lock.current) return;
    lock.current = true;
    onBusy(true);
    setBusy(true);
    setError("");
    setNotice("");
    setProgress(0);
    try {
      validateTaskFile(task.stage, file.name, file.size);
      if (task.stage === "encoding") await uploadVideo(file);
      else await uploadText(file);
    } catch (reason) {
      setError(reason.message || "上传失败，请重试。");
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  async function uploadFile(file, beginUpload, finishUpload) {
    const upload = await beginUpload(task.id, {
      name: file.name,
      size: file.size,
    });
    if (upload.error) throw new Error(upload.error);
    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", upload.url);
      xhr.setRequestHeader("Content-Type", upload.contentType);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable)
          setProgress(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(new Error("上传失败，请重试。"));
      xhr.onerror = () =>
        reject(new Error("无法连接存储服务，请检查网络和存储跨域配置。"));
      xhr.timeout = 3600000;
      xhr.ontimeout = () => reject(new Error("上传超时，请重试。"));
      xhr.send(file);
    });
    const result = await finishUpload(upload.ticket);
    if (result.error) throw new Error(result.error);
  }
  async function download(id) {
    setError("");
    try {
      const result = await getTaskDownload(id);
      if (result.error) throw new Error(result.error);
      window.location.assign(result.url);
    } catch (reason) {
      setError(reason.message || "下载失败，请重试。");
    }
  }
  return (
    <section className="task-files" aria-label="任务成果">
      <h3>任务成果 · {rule.label}</h3>
      {task.stage === "proofreading" ? <Button onClick={() => setDiffOpen(true)} disabled={busy}>查看差异</Button> : null}
      {diffOpen ? <SubtitleDiff task={task} onClose={() => setDiffOpen(false)} /> : null}
      {task.permissions.canUpload ? (
        <label>
          上传{rule.label}
          <input
            type="file"
            accept={rule.accept}
            disabled={busy}
            onChange={(event) => {
              const target = event.currentTarget;
              startTransition(() => upload({ target }));
            }}
          />
        </label>
      ) : null}
      <p>
        {task.stage === "encoding"
          ? "支持 MP4、MKV、WebM、MOV、M4V，小于 5 GiB。上传后生成视频详情页，可继续编辑信息；推荐 MP4 或 WebM 以便浏览器播放。"
          : `仅支持 ${rule.accept}，最大 10 MiB。新上传会保留历史版本。`}
      </p>
      {busy ? (
        <div role="status">
          <Progress percent={progress} />
          <p>
            {progress === 100
              ? "正在保存成果，请勿关闭窗口…"
              : "正在上传，请勿关闭窗口…"}
          </p>
        </div>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p role="alert" className="inline-error">
          {error}
        </p>
      ) : null}
      {task.videoId ? (
        <Link href={`/station/videos/${task.videoId}`}>
          查看 / 编辑视频详情 →
        </Link>
      ) : null}
      {task.files?.length ? (
        <ul>
          {task.files.map((file) => (
            <li key={file.id}>
              <Button type="link" onClick={() => download(file.id)}>
                v{file.version} · {file.name}
              </Button>
              <small>{(file.size / 1024 ** 2).toFixed(2)} MiB</small>
            </li>
          ))}
        </ul>
      ) : (
        <p>尚未上传成果。</p>
      )}
    </section>
  );
}
