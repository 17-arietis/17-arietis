import { fail } from "./errors.js";

export const taskFileTypes = {
  translation: { accept: ".txt", label: "TXT 文本", limit: 10 * 1024 ** 2 },
  timing: { accept: ".ass", label: "ASS 字幕", limit: 10 * 1024 ** 2 },
  proofreading: { accept: ".ass", label: "ASS 字幕", limit: 10 * 1024 ** 2 },
  encoding: { accept: ".mp4,.mkv,.webm,.mov,.m4v", label: "视频", limit: 5 * 1024 ** 3 - 1 },
};

export function validateTaskFile(stage, name, size) {
  const rule = taskFileTypes[stage];
  const extension = typeof name === "string" ? name.slice(name.lastIndexOf('.')).toLowerCase() : "";
  if (!rule || !name || name.length > 255 || /[\\/\x00-\x1f]/.test(name) || !rule.accept.split(',').includes(extension))
    throw fail(400, `请上传${rule?.label || "支持的"}文件`);
  if (!Number.isSafeInteger(size) || size <= 0 || size > rule.limit)
    throw fail(400, stage === "encoding" ? "视频须小于 5 GiB 且不能为空" : "字幕或文本须不超过 10 MiB 且不能为空");
  return extension;
}
