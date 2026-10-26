"use client";

import { useState, useTransition } from "react";
import { App, Button, Form, Input, Modal, Select } from "antd";

import { projectStatusNames as statusNames } from "@/lib/workflow.js";
import VideoTimeInput from "./VideoTimeInput.jsx";

export default function ProjectEditor({ project = null, onSave }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const { message } = App.useApp();
  function submit(values) {
    const durationMs = values.duration;
    if (!durationMs) {
      setError("请选择大于零的视频总时长。");
      return;
    }
    startSaving(async () => {
      setError("");
      try {
        const result = await onSave({
          title: values.title,
          description: values.description,
          status: values.status,
          durationMs,
          ...(project ? { id: project.id } : {}),
        });
        if (result.error) {
          setError(result.error);
          return;
        }
        setOpen(false);
        message.success(project ? "项目已更新。" : "新项目已创建。");
      } catch {
        setError("暂时无法保存，请稍后重试。");
      }
    });
  }
  const options = Object.entries(statusNames).map(([value, label]) => ({
    value,
    label,
    disabled:
      value === "completed" &&
      !project?.canFinish &&
      project?.status !== "completed",
  }));
  if (project?.status && !statusNames[project.status])
    options.push({ value: project.status, label: project.status });
  return (
    <>
      <button
        className={project ? "station-project-edit" : "button button-primary"}
        aria-label={project ? "编辑" + project.title : undefined}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        {project ? "编辑项目 ↗" : "＋ 新建项目"}
      </button>
      <Modal
        title={project ? "编辑项目" : "新建项目"}
        open={open}
        onCancel={() => !saving && setOpen(false)}
        footer={null}
        destroyOnHidden
        keyboard={!saving}
        mask={{ closable: !saving }}
        closable={!saving}
        focusable={{ trap: true }}
        className="station-dialog"
        width={640}
      >
        <Form
          layout="vertical"
          onFinish={submit}
          preserve={false}
          disabled={saving}
          initialValues={{
            title: project?.title || "",
            description: project?.description || "",
            status: project?.status || "in_progress",
            duration: project?.durationMs ?? null,
          }}
        >
          <Form.Item
            name="title"
            label="项目名称"
            rules={[
              { required: true, whitespace: true, message: "请填写项目名称。" },
            ]}
          >
            <Input maxLength={255} autoFocus />
          </Form.Item>
          <Form.Item name="description" label="项目说明">
            <Input.TextArea maxLength={10000} rows={3} />
          </Form.Item>
          <Form.Item
            name="duration"
            label="视频总时长"
            rules={[{ required: true, message: "请选择视频总时长。" }]}
            extra="选择时、分、秒。任务时间段以此为上限。"
          >
            <VideoTimeInput label="视频总时长" />
          </Form.Item>
          <Form.Item name="status" label="项目状态">
            <Select options={options} />
          </Form.Item>
          {project ? (
            <p className="muted-label">
              已完成 {project.doneTaskCount}/{project.taskCount}{" "}
              个任务。进度按任务状态统计。
            </p>
          ) : null}
          {error ? (
            <p className="inline-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="modal-actions">
            <Button disabled={saving} onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              保存项目
            </Button>
          </div>
        </Form>
      </Modal>
    </>
  );
}
