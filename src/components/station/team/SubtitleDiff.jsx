"use client";

import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Modal,
  Pagination,
  Segmented,
  Spin,
} from "antd";
import {
  getSubtitleDiff,
  getSubtitleDiffOptions,
} from "@/app/station/actions.js";
import "./subtitle-diff.css";

const names = {
  modified: "修改",
  added: "＋ 新增",
  removed: "− 删除",
  metadata: "时间 / 样式",
  same: "未改动",
};
const PAGE_SIZE = 50;

export function subtitleTime(ms) {
  const centiseconds = Math.floor(ms / 10);
  return `${String(Math.floor(centiseconds / 360000)).padStart(2, "0")}:${String(Math.floor(centiseconds / 6000) % 60).padStart(2, "0")}:${String(Math.floor(centiseconds / 100) % 60).padStart(2, "0")}.${String(centiseconds % 100).padStart(2, "0")}`;
}

function TextSide({ row, side }) {
  const event = row[side];
  return (
    <div className="subtitle-diff-side">
      <span className="subtitle-diff-side-label">
        {side === "before" ? "修改前" : "修改后"}
      </span>
      {!event ? (
        <span className="subtitle-diff-muted">
          {side === "before" ? "此版本无此句" : "此句已删除"}
        </span>
      ) : (
        <span className="subtitle-diff-text">
          {row.parts
            .filter((p) => p.type !== (side === "before" ? "added" : "removed"))
            .map((part, index) =>
              part.type === "removed" ? (
                <del key={index}>{part.text}</del>
              ) : part.type === "added" ? (
                <ins key={index}>{part.text}</ins>
              ) : (
                <span key={index}>{part.text}</span>
              ),
            )}
          {!event.text ? (
            <span className="subtitle-diff-muted">（无可见文字）</span>
          ) : null}
        </span>
      )}
    </div>
  );
}

function DiffRow({ row }) {
  const event = row.after || row.before;
  return (
    <article className="subtitle-diff-row">
      <div className="subtitle-diff-row-meta">
        <strong>{names[row.kind]}</strong>
        <span>
          {subtitleTime(event.startMs)} — {subtitleTime(event.endMs)}
        </span>
        <span>
          源行 {row.before?.line ?? "—"} → {row.after?.line ?? "—"}
        </span>
      </div>
      <div className="subtitle-diff-pair">
        <TextSide row={row} side="before" />
        <TextSide row={row} side="after" />
      </div>
      {row.timeChanged ? (
        <p className="subtitle-diff-muted">
          时间：{subtitleTime(row.before.startMs)} —{" "}
          {subtitleTime(row.before.endMs)} → {subtitleTime(row.after.startMs)} —{" "}
          {subtitleTime(row.after.endMs)}
        </p>
      ) : null}
      {row.styleChanged || (!row.before?.text && !row.after?.text) ? (
        <details className="subtitle-diff-raw">
          <summary>样式 / 特效变化 · 查看 ASS 详情</summary>
          <div className="subtitle-diff-pair">
            {["before", "after"].map((side) => (
              <div key={side}>
                <small>{side === "before" ? "修改前" : "修改后"}</small>
                <pre>{row[side]?.raw ?? "（无）"}</pre>
                <pre>{JSON.stringify(row[side]?.attributes, null, 2)}</pre>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </article>
  );
}

function fileLabel(file) {
  return `${file.stage === "timing" ? `时轴 · ${file.assignee} · ${subtitleTime(file.startMs)}—${subtitleTime(file.endMs)}` : "校对"} · v${file.version} · ${file.name}`;
}

export default function SubtitleDiff({ task, onClose }) {
  const [files, setFiles] = useState([]);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [mode, setMode] = useState("split");
  const [context, setContext] = useState(false);
  const [page, setPage] = useState(1);
  const [otherPage, setOtherPage] = useState(1);
  const request = useRef(0);

  async function compare(before, after, token) {
    setResult(null);
    setError("");
    setBusy(true);
    setPage(1);
    setOtherPage(1);
    try {
      const data = await getSubtitleDiff(
        task.id,
        Number(before),
        Number(after),
      );
      if (request.current !== token) return;
      if (data.error) setError(data.error);
      else setResult(data);
    } catch {
      if (request.current === token) setError("暂时无法读取字幕，请重试。");
    } finally {
      if (request.current === token) setBusy(false);
    }
  }

  async function load() {
    const token = ++request.current;
    setBusy(true);
    setError("");
    try {
      const data = await getSubtitleDiffOptions(task.id);
      if (request.current !== token) return;
      if (data.error) {
        setError(data.error);
        setBusy(false);
        return;
      }
      setFiles(data.files);
      const own = data.files.filter((f) => f.taskId === task.id);
      const after = own[0]?.id;
      const before =
        own[1]?.id || data.files.find((f) => f.stage === "timing")?.id;
      setAfterId(after ? String(after) : "");
      setBeforeId(before ? String(before) : "");
      if (before && after) await compare(before, after, token);
      else setBusy(false);
    } catch {
      if (request.current === token) {
        setError("暂时无法加载版本，请重试。");
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    startTransition(() => load());
    return () => {
      request.current++;
    };
    // The dialog is mounted fresh each time; task identity is its only load dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  function select(side, value) {
    let before = side === "before" ? value : beforeId,
      after = side === "after" ? value : afterId;
    if (before === after)
      before = String(files.find((f) => String(f.id) !== after)?.id || "");
    setBeforeId(before);
    setAfterId(after);
    if (before && after)
      startTransition(() => compare(before, after, ++request.current));
  }

  const visible = useMemo(
    () =>
      result?.rows.filter(
        (row) =>
          ["modified", "added", "removed"].includes(row.kind) ||
          (context && row.kind === "same"),
      ) || [],
    [result, context],
  );
  const other = useMemo(
    () => result?.rows.filter((row) => row.kind === "metadata") || [],
    [result],
  );
  const counts = result?.counts;
  return (
    <Modal
      open
      title="字幕差异"
      onCancel={onClose}
      footer={null}
      width={1040}
      className="subtitle-diff-modal"
    >
      <div className={`subtitle-diff subtitle-diff-${mode}`}>
        <p className="subtitle-diff-muted">
          校对 · {subtitleTime(task.startMs)} — {subtitleTime(task.endMs)}
        </p>
        {files.length ? (
          <div className="subtitle-diff-versions">
            <label>
              修改前
              <select
                value={beforeId}
                disabled={busy}
                onChange={(e) => select("before", e.target.value)}
              >
                {!beforeId ? <option value="">暂无可比较版本</option> : null}
                {files
                  .filter((f) => String(f.id) !== afterId)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {fileLabel(f)}
                    </option>
                  ))}
              </select>
            </label>
            <span aria-hidden="true">→</span>
            <label>
              修改后
              <select
                value={afterId}
                disabled={busy}
                onChange={(e) => select("after", e.target.value)}
              >
                {!afterId ? <option value="">尚未上传校对成果</option> : null}
                {files
                  .filter((f) => f.taskId === task.id)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {fileLabel(f)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        ) : null}
        {error ? (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button
                onClick={() =>
                  startTransition(() =>
                    files.length && beforeId && afterId
                      ? compare(beforeId, afterId, ++request.current)
                      : load(),
                  )
                }
              >
                重试
              </Button>
            }
          />
        ) : null}
        {busy ? (
          <div className="subtitle-diff-loading" role="status">
            <Spin />
            <span>正在读取并对比字幕…</span>
          </div>
        ) : null}
        {!busy && !error && !result ? (
          <Empty
            description={
              !afterId
                ? "尚未上传校对成果，上传 ASS 后即可查看差异。"
                : "暂无对比基准，请上传另一个校对版本或对应的前序时轴成果。"
            }
          />
        ) : null}
        {result ? (
          <>
            {result.partial ? (
              <Alert
                type="info"
                showIcon
                title={`仅比较所选时轴覆盖的 ${subtitleTime(result.range.startMs)} — ${subtitleTime(result.range.endMs)}，其余任务范围不计入差异。`}
              />
            ) : null}
            <div className="subtitle-diff-toolbar">
              <div>
                <strong>
                  {counts.modified + counts.added + counts.removed} 处内容变化
                </strong>
                <p className="subtitle-diff-muted">
                  ASS 样式标签已隐藏 · 换行按字幕内容显示
                </p>
              </div>
              <Segmented
                aria-label="显示方式"
                value={mode}
                onChange={setMode}
                options={[
                  { label: "并排", value: "split" },
                  { label: "行内", value: "inline" },
                ]}
              />
            </div>
            <div className="subtitle-diff-legend">
              <span>修改 {counts.modified}</span>
              <span>＋ 新增 {counts.added}</span>
              <span>− 删除 {counts.removed}</span>
              <Checkbox
                checked={context}
                onChange={(e) => {
                  setContext(e.target.checked);
                  setPage(1);
                }}
              >
                显示未改动字幕
              </Checkbox>
            </div>
            {visible.length ? (
              <>
                <div className="subtitle-diff-head">
                  <span>修改前</span>
                  <span>修改后</span>
                </div>
                {visible
                  .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                  .map((row, index) => (
                    <DiffRow key={`${page}-${index}`} row={row} />
                  ))}
                <Pagination
                  current={page}
                  pageSize={PAGE_SIZE}
                  total={visible.length}
                  onChange={setPage}
                  hideOnSinglePage
                  showSizeChanger={false}
                />
              </>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  result.rows.length
                    ? "字幕文字没有变化"
                    : "此时间范围内没有对白字幕"
                }
              />
            )}
            {other.length || result.metadata.length ? (
              <details className="subtitle-diff-other">
                <summary>
                  其他变化 · {other.length} 句时间 / 样式，
                  {result.metadata.length} 项文件设置
                </summary>
                {other
                  .slice((otherPage - 1) * PAGE_SIZE, otherPage * PAGE_SIZE)
                  .map((row, index) => (
                    <DiffRow key={`${otherPage}-${index}`} row={row} />
                  ))}
                <Pagination
                  current={otherPage}
                  pageSize={PAGE_SIZE}
                  total={other.length}
                  onChange={setOtherPage}
                  hideOnSinglePage
                  showSizeChanger={false}
                />
                {result.metadata.length ? (
                  <details className="subtitle-diff-raw">
                    <summary>文件级样式与脚本设置（不受时间范围限制）</summary>
                    {result.metadata.map((item) => (
                      <div key={item.key}>
                        <strong>{item.key}</strong>
                        <div className="subtitle-diff-pair">
                          <pre>{item.before}</pre>
                          <pre>{item.after}</pre>
                        </div>
                      </div>
                    ))}
                  </details>
                ) : null}
              </details>
            ) : null}
            <div className="subtitle-diff-footer">
              <span>仅查看差异 · 不更改成果文件</span>
              <span>对白按时间与文本对齐 · 注释不参与对比</span>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
