"use client";

import { useState, useTransition } from "react";
import { App, Button, Checkbox, Modal } from "antd";
import { pipeline, taskStatusNames, formatTimecode } from "@/lib/workflow.js";
import JoinProjectDialog from "./JoinProjectDialog.jsx";
import TaskDependencies from "./TaskDependencies.jsx";

function TaskCard({ task, project, onStatus, onSaveTask }) {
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
      id={`task-${task.id}`}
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

export default function ProjectTaskList({ project, onStatus, onSaveTask }) {
  const [onlyMine, setOnlyMine] = useState(false);
  return (
    <section className="workflow-board">
      <div className="station-section-title">
        <h2>工序与分工</h2>
        <Checkbox
          checked={onlyMine}
          onChange={(event) => setOnlyMine(event.target.checked)}
        >
          只看我的任务
        </Checkbox>
      </div>
      <div className="workflow-columns">
        {pipeline.map(([stage, name]) => {
          const tasks = project.tasks.filter(
            (task) => task.stage === stage && (!onlyMine || task.isMine),
          );
          return (
            <section className="workflow-stage" id={`stage-${stage}`} key={stage}>
              <h3>
                {name}
                <small>{tasks.length} 个任务</small>
              </h3>
              {tasks.length ? (
                tasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    project={project}
                    onStatus={onStatus}
                    onSaveTask={onSaveTask}
                  />
                ))
              ) : (
                <p className="quiet-empty">
                  {onlyMine
                    ? "你还没有参与这道工序。"
                    : "还没有任务，等待成员参与。"}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
