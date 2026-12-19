"use client";

import { useEffect, useState, useTransition } from "react";
import { App, Button, Modal } from "antd";
import { preparePosterUpload } from "@/app/station/actions.js";
import { uploadFile } from "@/lib/files/upload.js";
import { SeriesFields, VideoFields } from "./MetadataFields.jsx";

function initialForm(kind, item) {
  if (item)
    return {
      ...item,
      ...(kind === "video"
        ? { publishedAt: new Date(item.publishedAt).toISOString() }
        : {}),
    };
  return kind === "series"
    ? {
        name: "",
        description: "",
        poster: "",
        category: "",
        sortOrder: 0,
        tags: [],
      }
    : {
        title: "",
        episode: "",
        duration: "",
        objectKey: "",
        subtitleKey: "",
        poster: "",
        externalUrl: "",
        seriesId: "",
        tags: [],
        publishedAt: new Date().toISOString(),
      };
}

export default function ResourceEditor({
  kind,
  item = null,
  series = [],
  onSave,
  open,
  onClose,
  triggerLabel,
  afterClose,
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const visible = open ?? localOpen;
  const [form, setForm] = useState(() => initialForm(kind, item));
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const { message } = App.useApp();
  useEffect(() => {
    if (visible) {
      setForm(initialForm(kind, item));
      setError("");
    }
  }, [visible, kind, item]);
  const change = (field, value) =>
    setForm((current) => ({ ...current, [field]: value }));
  function close() {
    if (saving) return;
    if (onClose) onClose();
    else setLocalOpen(false);
  }
  function submit(event) {
    event.preventDefault();
    if (saving) return;
    setError("");
    const files = new FormData(event.currentTarget);
    const { poster, ...metadata } = form;
    if (item?.poster && !poster) metadata.poster = "";
    const tags = Array.isArray(form.tags)
      ? form.tags
      : (form.tags || "")
          .split(/[、,，\n]/)
          .map((tag) => tag.trim())
          .filter(Boolean);
    startSaving(async () => {
      try {
        const file = files.get("posterFile");
        const ticket = file?.name
          ? await uploadFile(file, (input) =>
              preparePosterUpload({ resource: kind, id: item?.id }, input))
          : undefined;
        const result = await onSave({ ...metadata, tags }, ticket);
        if (result.error) {
          setError(result.error);
          return;
        }
        message.success(
          kind === "series" ? "系列信息已保存。" : "视频信息已保存。",
        );
        if (onClose) onClose();
        else setLocalOpen(false);
      } catch (error) {
        setError(error.message || "暂时无法保存，请稍后重试。");
      }
    });
  }
  const title =
    kind === "series"
      ? item
        ? "编辑系列"
        : "新建系列"
      : item
        ? "编辑视频"
        : "发布视频";
  return (
    <>
      {triggerLabel ? (
        <button
          className="button button-muted"
          onClick={() => setLocalOpen(true)}
        >
          {triggerLabel}
        </button>
      ) : null}
      <Modal
        title={title}
        open={visible}
        onCancel={close}
        afterClose={afterClose}
        footer={null}
        destroyOnHidden
        keyboard={!saving}
        mask={{ closable: !saving }}
        closable={!saving}
        focusable={{ trap: true, focusTriggerAfterClose: !afterClose }}
        className="station-dialog station-editor-dialog"
        width={640}
      >
        <form className="editor-form" onSubmit={submit}>
          <fieldset disabled={saving}>
            <label>
              {kind === "series" ? "系列名称" : "视频标题"}
              <input
                value={(kind === "series" ? form.name : form.title) || ""}
                onChange={(event) =>
                  change(
                    kind === "series" ? "name" : "title",
                    event.target.value,
                  )
                }
                required
                maxLength={kind === "series" ? 200 : 500}
                autoFocus
              />
            </label>
            {kind === "series" ? (
              <SeriesFields form={form} change={change} />
            ) : (
              <VideoFields form={form} change={change} series={series} />
            )}
          </fieldset>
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
              {kind === "series" ? "保存系列" : "保存视频"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
