"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { App, Button, Checkbox, Modal } from "antd";
import { pipeline, taskStatusNames, formatTimecode, hasRange } from "@/lib/workflow.js";
import JoinProjectDialog from "./JoinProjectDialog.jsx";
import { proofreadingDragRange } from "@/lib/task-selection.js";
import TaskDependencies from "./TaskDependencies.jsx";
import TaskFiles from "./TaskFiles.jsx";

function TaskCard({ task, project, onStatus, onSaveTask, onUploadBusy }) {
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const [resetOpen, setResetOpen] = useState(false);
  const [cascade, setCascade] = useState(false);
  const { message } = App.useApp();
  function change(status, resetCascade = false) {
    startSaving(async () => {
      setError("");
      try {
        const result = await onStatus({
          taskId: task.id,
          status,
          cascade: resetCascade,
        });
        if (result.error) {
          setError(result.error);
          return;
        }
        setResetOpen(false);
        message.success("任务状态已更新。");
      } catch {
        setError("暂时无法更新，请稍后重试。");
      }
    });
  }
  return (
    <article

      className={`workflow-task ${task.isMine ? "workflow-task-mine" : ""}`}
    >
      <div className="workflow-task-heading">
        <strong>
          {task.assignee?.name || "待认领"}
          {task.isMine ? " · 我的任务" : ""}
        </strong>
        <span className={`workflow-status status-${task.status}`}>
          {task.status === "pending" && task.ready
            ? "可开始"
            : taskStatusNames[task.status]}
        </span>
      </div>
      <p className="workflow-time">
        {formatTimecode(task.startMs)} — {formatTimecode(task.endMs)}
      </p>
      {task.status !== "done" && task.blockedReasons.length ? (
        <p className="workflow-blocked">{task.blockedReasons.join("；")}</p>
      ) : null}
      <TaskDependencies task={task} />
      <TaskFiles task={task} onBusy={onUploadBusy} />
      <div className="workflow-actions">
        {task.permissions.canStart ? (
          <Button
            type="primary"
            loading={saving}
            onClick={() => change("in_progress")}
          >
            开始任务
          </Button>
        ) : null}
        {task.permissions.canComplete ? (
          <Button
            type="primary"
            loading={saving}
            onClick={() => change("done")}
          >
            确认完成
          </Button>
        ) : null}
        {task.permissions.canEdit ? (
          <JoinProjectDialog
            project={project}
            task={task}
            onSave={onSaveTask}
          />
        ) : null}
        {task.permissions.canReset ? (
          <Button
            disabled={saving}
            onClick={() => {
              setCascade(false);
              setError("");
              setResetOpen(true);
            }}
          >
            退回待开始
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
      <Modal
        title="退回待开始"
        open={resetOpen}
        onCancel={() => !saving && setResetOpen(false)}
        onOk={() => change("pending", cascade)}
        confirmLoading={saving}
        okText="确认退回"
        cancelText="取消"
        closable={!saving}
        mask={{ closable: !saving }}
      >
        <p>
          退回后需要重新确认完成，前序有效后才能继续制作。已有成果文件会保留。
        </p>
        <Checkbox
          checked={cascade}
          onChange={(event) => setCascade(event.target.checked)}
        >
          同时退回所有受影响的后序任务
        </Checkbox>
        {error ? (
          <p className="inline-error" role="alert">
            {error}
          </p>
        ) : null}
      </Modal>
    </article>
  );
}

export default function ProjectTaskList({ project, onStatus, onSaveTask, onJoin }) {
  const [onlyMine, setOnlyMine] = useState(false);
  const [selection, setSelection] = useState(null);
  const [drag, setDrag] = useState(null);
  const [hover, setHover] = useState(null);
  const dragRef = useRef(null);
  const [activeId, setActiveId] = useState(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const activeTask = project.tasks.find((task) => task.id === activeId);
  const duration = project.durationMs || 0;
  const canSelect = duration > 0 && project.permissions.canJoin;
  useEffect(() => {
    function openLinkedTask() {
      const hash = window.location.hash.slice(1);
      if (hash.startsWith('task-')) setActiveId(hash.slice(5));
    }
    openLinkedTask();
    window.addEventListener('hashchange', openLinkedTask);
    return () => window.removeEventListener('hashchange', openLinkedTask);
  }, []);
  function timeAt(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.min(duration, Math.max(0, (event.clientY - rect.top) / rect.height * duration));
  }
  function minuteRange(anchorMs, currentMs, stage) {
    if (stage === 'encoding') return { startMs: 0, endMs: duration };
    if (stage === 'proofreading') {
      return proofreadingDragRange(anchorMs, currentMs, duration, project.taskRanges);
    }
    const minute = 60_000;
    // Cover whole minutes; the final partial minute ends at the video boundary.
    const startMs = Math.min(
      Math.floor(Math.min(anchorMs, currentMs) / minute) * minute,
      Math.max(0, Math.ceil(duration / minute) * minute - minute),
    );
    const endMs = Math.min(duration, Math.max(
      startMs + minute,
      Math.ceil(Math.max(anchorMs, currentMs) / minute) * minute,
    ));
    return { startMs, endMs };
  }
  function cancelDrag() { dragRef.current = null; setDrag(null); }
  function begin(event, stage) {
    if (!canSelect || event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const anchorMs = timeAt(event);
    const value = { stage, anchorMs, ...minuteRange(anchorMs, anchorMs, stage), y: event.clientY };
    dragRef.current = value;
    setDrag(value);
  }
  function showHover(event, stage) {
    if (event.target.closest('.project-time-task')) {
      setHover(null);
      return;
    }
    if (!duration || event.pointerType === 'touch') return;
    const timeMs = Math.floor(timeAt(event) / 60_000) * 60_000;
    setHover((current) => current?.stage === stage && current.timeMs === timeMs
      ? current : { stage, timeMs });
  }
  function move(event, stage) {
    showHover(event, stage);
    if (!dragRef.current) return;
    const value = { ...dragRef.current, ...minuteRange(dragRef.current.anchorMs, timeAt(event), dragRef.current.stage) };
    dragRef.current = value;
    setDrag(value);
  }
  function finish(event) {
    const value = dragRef.current;
    if (!value) return;
    const end = timeAt(event);
    cancelDrag();
    if (Math.abs(event.clientY - value.y) < 4) return;
    const { startMs, endMs } = minuteRange(value.anchorMs, end, value.stage);
    if (endMs <= startMs) return;
    setHover(null);
    setSelection(value.stage === 'encoding' ? { stage: value.stage, startMs: 0, endMs: duration } : { stage: value.stage, startMs, endMs });
  }
  const visible = project.tasks.filter((task) => !onlyMine || task.isMine);
  return (
    <section className="workflow-board project-time-board">
      <div className="station-section-title">
        <h2>工序与分工</h2>
        <Checkbox
          checked={onlyMine}
          onChange={(event) => setOnlyMine(event.target.checked)}
        >
          只看我的任务
        </Checkbox>
      </div>
      <div className="project-time-scroll">
        <div
          className="project-time-table"
          role="table"
          aria-label="视频时间与处理阶段"
        >
          <div className="project-time-header" role="row">
            <div role="columnheader">视频时间 ↓</div>
            {pipeline.map(([stage, name]) => (
              <div role="columnheader" key={stage} id={`stage-${stage}`}>
                <strong>{name}</strong>
                <small>
                  {visible.filter((task) => task.stage === stage).length} 个任务
                </small>
                <Button
                  size="small"
                  type="text"
                  disabled={!canSelect}
                  onClick={() =>
                    setSelection({ stage, startMs: 0, endMs: duration })
                  }
                >
                  选择时间段
                </Button>
              </div>
            ))}
          </div>
          <div className="project-time-body" role="row">
            <div className="project-time-ruler" role="cell">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
                <span key={ratio} style={{ top: `${ratio * 100}%` }}>
                  {duration
                    ? formatTimecode(
                        Math.floor((duration * ratio) / 1000) * 1000,
                      ).split(".")[0]
                    : "—"}
                </span>
              ))}
            </div>
            {pipeline.map(([stage, name]) => (
              <div
                key={stage}
                role="cell"
                aria-label={`${name}时间区域`}
                aria-describedby="time-board-help"
                className={`project-time-lane ${canSelect ? "can-select" : ""}`}
                tabIndex={canSelect ? 0 : undefined}
                onPointerDown={(event) => begin(event, stage)}
                onPointerMove={(event) => move(event, stage)}
                onPointerEnter={(event) => showHover(event, stage)}
                onPointerLeave={() => setHover(null)}
                onPointerUp={finish}
                onPointerCancel={cancelDrag}
                onLostPointerCapture={cancelDrag}
                onKeyDown={(event) => {
                  if (event.key === "Escape") cancelDrag();
                }}
              >
                {visible
                  .filter(
                    (task) =>
                      task.stage === stage && hasRange(task) && duration,
                  )
                  .map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      id={`task-${task.id}`}
                      className={`project-time-task status-${task.status} ${task.isMine ? "is-mine" : ""}`}
                      style={{
                        top: `${Math.min(100, (task.startMs / duration) * 100)}%`,
                        height: `${Math.max(0, ((Math.min(duration, task.endMs) - task.startMs) / duration) * 100)}%`,
                      }}
                      title={`${task.assignee?.name || "待认领"} · ${formatTimecode(task.startMs)} — ${formatTimecode(task.endMs)}`}
                      onClick={() => setActiveId(task.id)}
                    >
                      <strong>
                        {task.assignee?.name || "待认领"}
                        {task.isMine ? " · 我的" : ""}
                      </strong>
                      <span>{taskStatusNames[task.status]}</span>
                      <small>
                        {formatTimecode(task.startMs)}
                        <br />
                        {formatTimecode(task.endMs)}
                      </small>
                    </button>
                  ))}
                {hover?.stage === stage && !selection && !activeTask ? (
                  <div
                    className="project-time-cursor"
                    style={{ top: `${(hover.timeMs / duration) * 100}%` }}
                  >
                    <span
                      className={
                        hover.timeMs / duration < 0.08 ? "is-below" : ""
                      }
                    >
                      {formatTimecode(hover.timeMs).split(".")[0]}
                    </span>
                  </div>
                ) : null}
                {drag?.stage === stage ? (
                  <div
                    className="project-time-selection"
                    style={{
                      top: `${(Math.min(drag.startMs, drag.endMs) / duration) * 100}%`,
                      height: `${(Math.abs(drag.endMs - drag.startMs) / duration) * 100}%`,
                    }}
                  >
                    {formatTimecode(Math.min(drag.startMs, drag.endMs))} —{" "}
                    {formatTimecode(Math.max(drag.startMs, drag.endMs))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      {visible
        .filter((task) => !hasRange(task) || !duration)
        .map((task) => (
          <Button key={task.id} onClick={() => setActiveId(task.id)}>
            查看未定位任务 · {task.assignee?.name || "待认领"}
          </Button>
        ))}
      {selection ? (
        <JoinProjectDialog
          project={project}
          onSave={onJoin}
          selection={selection}
          onClose={() => setSelection(null)}
        />
      ) : null}
      <Modal
        title="任务详情"
        open={!!activeTask}
        footer={null}
        closable={!uploadBusy}
        keyboard={!uploadBusy}
        mask={{ closable: !uploadBusy }}
        onCancel={() => !uploadBusy && setActiveId(null)}
        width={720}
        destroyOnHidden
      >
        {activeTask ? (
          <TaskCard
            key={activeTask.id}
            task={activeTask}
            project={project}
            onStatus={onStatus}
            onSaveTask={onSaveTask}
            onUploadBusy={setUploadBusy}
          />
        ) : null}
      </Modal>
    </section>
  );
}
