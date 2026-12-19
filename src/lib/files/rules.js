import { fail } from "../errors.js";

export const posterExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
export const posterFileTypes = Object.keys(posterExtensions);
const maxPosterSize = 2 * 1024 ** 2;

export function posterFileError(file) {
  if (!posterFileTypes.includes(file.type))
    return "请选择 JPG、PNG、WebP 或 GIF 图片。";
  if (!Number.isSafeInteger(file.size) || file.size <= 0) return "封面图片为空，请重新选择。";
  if (file.size > maxPosterSize) return "封面图片不能超过 2 MiB。";
  return "";
}

export const maxTextBytes = 10 * 1024 ** 2;
const videoFormats = {
  ".mp4": "video/mp4",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
};
const videoExtensions = Object.keys(videoFormats);
const videoLabels = videoExtensions.map((ext) => ext.slice(1).toUpperCase()).join("、");

function textRule(label, extension) {
  return {
    kind: "text",
    label,
    limit: maxTextBytes,
    formats: { [extension]: "text/plain" },
    accept: extension,
    hint: `仅支持 ${extension}，最大 10 MiB。新上传会保留历史版本。`,
  };
}

const subtitle = textRule("ASS 字幕", ".ass");
export const taskFileTypes = {
  translation: textRule("TXT 文本", ".txt"),
  timing: subtitle,
  proofreading: subtitle,
  encoding: {
    kind: "video",
    label: "视频",
    limit: 5 * 1024 ** 3 - 1,
    formats: videoFormats,
    accept: videoExtensions.join(","),
    hint: `支持 ${videoLabels}，小于 5 GiB。上传后生成视频详情页，可继续编辑信息。推荐 MP4 或 WebM 以便浏览器播放。`,
  },
};

export function validateTaskFileSize(rule, size) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > rule.limit)
    throw fail(400, rule.kind === "video" ? "视频须小于 5 GiB 且不能为空" : "字幕或文本须不超过 10 MiB 且不能为空");
}

export function validateTaskFile(stage, name, size) {
  if (!Object.hasOwn(taskFileTypes, stage)) throw fail(400, "该工序不支持上传");
  const rule = taskFileTypes[stage];
  if (typeof name !== "string" || name.length > 255 || /[\\/\x00-\x1f]/.test(name))
    throw fail(400, "文件名无效");
  const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (!Object.hasOwn(rule.formats, extension)) throw fail(400, `请上传${rule.label}文件`);
  validateTaskFileSize(rule, size);
  return { extension, contentType: rule.formats[extension], kind: rule.kind };
}
