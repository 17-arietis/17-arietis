"use client";

import { startTransition, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Button, Progress } from "antd";
import {
  prepareTaskUpload,
  finishTaskUpload,
  getTaskDownload,
} from "@/app/station/actions.js";
import { uploadFile } from "@/lib/files/upload.js";
import { taskFileTypes, validateTaskFileSize } from "@/lib/files/rules.js";

const SubtitleDiff = dynamic(() => import("./SubtitleDiff.jsx"));

export default function TaskFiles({ task, onBusy }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [diffOpen, setDiffOpen] = useState(false);
  const lock = useRef(false);
  const rule = taskFileTypes[task.stage];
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
      validateTaskFileSize(rule, file.size);
      const ticket = await uploadFile(
        file,
        ({ name, size }) => prepareTaskUpload(task.id, { name, size }),
        setProgress,
      );
      const result = await finishTaskUpload(ticket);
      if (result.error) throw new Error(result.error);
      setNotice(result.message);
    } catch (reason) {
      setError(reason.message || "上传失败，请重试。");
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy(false);
    }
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
      <p>{rule.hint}</p>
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
