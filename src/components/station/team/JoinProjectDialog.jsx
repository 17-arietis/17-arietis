"use client";

import { useState, useTransition } from "react";
import { App, Button, Form, Modal, Select } from "antd";
import VideoTimeInput from "./VideoTimeInput.jsx";
import { coverTimingTasks } from "@/lib/task-selection.js";
import {
  pipeline,
  stageNames,
  formatTimecode,
  overlaps,
  taskReadiness,
} from "@/lib/workflow.js";

const timeRule = { required: true, message: "请选择小时、分钟和秒。" };

export default function JoinProjectDialog({ project, onSave, task = null, selection = null, onClose }) {
  const [open, setOpen] = useState(!!selection);
  function close() {
    setOpen(false);
    onClose?.();
  }
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const stage = Form.useWatch("stage", form) || task?.stage || selection?.stage || "translation";
  const startValue = Form.useWatch("start", form);
  const endValue = Form.useWatch("end", form);
  const startMs = stage === "encoding" ? 0 : startValue;
  const endMs =
    stage === "encoding" ? project.durationMs : endValue;
  const candidate = { stage, startMs, endMs, userId: "preview" };
  const peers = project.taskRanges.filter(
    (item) => item.stage === stage && item.id !== task?.id,
  );
  const conflicts = peers.filter((item) => overlaps(item, candidate));
  const readiness = taskReadiness(
    candidate,
    project.taskRanges,
    project.durationMs,
  );
  function submit(values) {
    if (
      startMs == null ||
      endMs == null ||
      endMs <= startMs ||
      endMs > project.durationMs
    ) {
      setError("请选择有效范围，结束时间不能超过视频总时长。");
      return;
    }
    startSaving(async () => {
      setError("");
      try {
        const input = task
          ? {
              taskId: task.id,
              startMs,
              endMs,
              ...(project.canManageTasks
                ? { userId: values.userId || null }
                : {}),
            }
          : { projectId: project.id, stage: selection?.stage || values.stage, startMs, endMs };
        const result = await onSave(input);
        if (result.error) {
          setError(result.error);
          return;
        }
        close();
        message.success(
          task ? "任务已更新。" : "已参与项目，可在我的任务中跟进。",
        );
      } catch {
        setError("暂时无法保存，请稍后重试。");
      }
    });
  }
  return (
    <>
      {!selection && <Button
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        disabled={!task && !project.permissions.canJoin}
      >
        {task ? "调整任务" : "参与项目"}
      </Button>}
      <Modal
        title={task ? "调整任务" : `参与项目 · ${project.title}`}
        open={open}
        footer={null}
        destroyOnHidden
        onCancel={() => !saving && close()}
        closable={!saving}
        keyboard={!saving}
        mask={{ closable: !saving }}
        width={680}
      >
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          disabled={saving}
          onFinish={submit}
          onValuesChange={(_, values) => {
            if ((selection?.stage || values.stage) !== "proofreading") return;
            if (task && task.status !== "pending") return;
            const range = coverTimingTasks(
              { startMs: values.start, endMs: values.end },
              project.taskRanges,
            );
            if (range.startMs !== values.start || range.endMs !== values.end) {
              form.setFieldsValue({ start: range.startMs, end: range.endMs });
            }
          }}
          initialValues={{
            stage: task?.stage || selection?.stage || "translation",
            start: task?.startMs ?? selection?.startMs ?? 0,
            end: task?.endMs ?? selection?.endMs ?? project.durationMs,
            userId: task?.userId || "",
          }}
        >
          <p>视频总时长：{formatTimecode(project.durationMs)}</p>
          {stage === "proofreading" ? (
            <p className="workflow-notice">
              所选范围会自动覆盖相交的已认领时轴任务；未认领的区间可自由选择。
            </p>
          ) : null}
          {selection ? <p>处理阶段：{stageNames[selection.stage]}</p> : <Form.Item name="stage" label="负责工序">
            <Select
              disabled={!!task}
              options={pipeline.map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>}
          {stage === "encoding" ? (
            <p className="workflow-notice">
              压制负责整集：{formatTimecode(0)} —{" "}
              {formatTimecode(project.durationMs)}
            </p>
          ) : (
            <div className="workflow-time-fields">
              <Form.Item name="start" label="开始时间" rules={[timeRule]}>
                <VideoTimeInput
                  label="开始时间"
                  disabled={!!task && task.status !== "pending"}
                />
              </Form.Item>
              <Form.Item name="end" label="结束时间" rules={[timeRule]}>
                <VideoTimeInput
                  label="结束时间"
                  disabled={!!task && task.status !== "pending"}
                />
              </Form.Item>
            </div>
          )}
          {task && project.canManageTasks ? (
            <Form.Item name="userId" label="负责人">
              <Select
                options={[
                  { value: "", label: "待认领" },
                  ...project.assignableMembers.map((member) => ({
                    value: member.id,
                    label: member.name,
                  })),
                ]}
              />
            </Form.Item>
          ) : null}
          <div className="workflow-range-list">
            <strong>{stageNames[stage]}已安排的时间段</strong>
            {peers.length ? (
              peers.map((item) => (
                <div key={item.id}>
                  {formatTimecode(item.startMs)} — {formatTimecode(item.endMs)}{" "}
                  · {item.assignee?.name || "待认领"}
                </div>
              ))
            ) : (
              <p>还没有安排，可以率先参与。</p>
            )}
          </div>
          {conflicts.length ? (
            <p className="workflow-notice">
              所选范围与已有任务重叠。完全匹配的待认领任务可以直接认领。
            </p>
          ) : null}
          {stage !== "translation" && startMs != null && endMs > startMs ? (
            <div className="workflow-notice">
              <strong>前序依赖</strong>
              {readiness.upstream.map((item) => (
                <div key={item.id}>
                  {stageNames[item.stage]} · {item.assignee?.name || "待认领"} ·{" "}
                  {formatTimecode(item.startMs)} — {formatTimecode(item.endMs)}
                </div>
              ))}
              <p>
                {readiness.ready
                  ? "前序已完成，可以开始。"
                  : "可以先认领，前序完整覆盖且全部完成后才能开始。"}
              </p>
              {readiness.missingRanges.map((range) => (
                <div key={range.startMs}>
                  前序尚缺：{formatTimecode(range.startMs)} —{" "}
                  {formatTimecode(range.endMs)}
                </div>
              ))}
            </div>
          ) : null}
          {error ? (
            <p className="inline-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="modal-actions">
            <Button disabled={saving} onClick={close}>
              取消
            </Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              {task ? "保存调整" : "确认参与"}
            </Button>
          </div>
        </Form>
      </Modal>
    </>
  );
}
