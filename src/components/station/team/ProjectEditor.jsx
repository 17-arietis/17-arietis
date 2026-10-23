"use client";

import { useState, useTransition } from "react";
import { App, Button, Form, Input, Modal, Select } from "antd";

const statusNames = {
  in_progress: "进行中",
  paused: "已暂停",
  completed: "已完成",
  cancelled: "已取消",
};

export default function ProjectEditor({ project = null, onSave }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const { message } = App.useApp();
  function submit(values) {
    startSaving(async () => {
      setError("");
      try {
        const result = await onSave({
          ...values,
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
            <Button onClick={() => setOpen(false)}>取消</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              保存项目
            </Button>
          </div>
        </Form>
      </Modal>
    </>
  );
}
