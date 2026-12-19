import { parseAss } from "../../lib/ass-diff.js";
import { fail } from "../../lib/errors.js";
import { maxTextBytes } from "../../lib/files/rules.js";
import { readObject } from "../storage/s3.js";

export async function readTaskText(key, expectedSize) {
  const bytes = await readObject(key, { maxBytes: maxTextBytes });
  if (expectedSize !== undefined && bytes.length !== expectedSize)
    throw fail(400, "文件大小不符，请重新上传");
  const bom = bytes.toString("hex", 0, 2);
  const encoding = bom === "fffe" ? "utf-16le" : bom === "feff" ? "utf-16be" : "utf-8";
  let text;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw fail(400, "文本编码无法识别，请保存为 UTF-8 后重新上传");
  }
  if (!text || text.includes("\0")) throw fail(400, "文件不是有效的纯文本");
  return text;
}

export async function verifyTaskText({ key, size }, extension) {
  const text = await readTaskText(key, size);
  if (extension === ".ass") parseAss(text);
}

// Inspect only the container header. Decoding a multi-GiB video here would
// defeat direct uploads. WebM and Matroska share an EBML header with a DocType.
function matchesContainer(bytes, extension, size) {
  if (bytes.length < 12) return false;
  if (extension === ".mkv" || extension === ".webm") {
    if (bytes.readUInt32BE(0) !== 0x1a45dfa3) return false;
    const docType = extension === ".mkv" ? "matroska" : "webm";
    return bytes.includes(Buffer.from([0x42, 0x82, 0x80 | docType.length, ...Buffer.from(docType)]));
  }

  // ISO base media / QuickTime. Older QuickTime files may omit ftyp.
  const length = bytes.readUInt32BE(0);
  const box = bytes.toString("latin1", 4, 8);
  if (length < 8 || length > size) return false;
  if (box !== "ftyp")
    return extension === ".mov" && ["moov", "mdat", "wide"].includes(box);
  if (length < 16 || length % 4 || length >= size) return false;
  const brand = bytes.toString("latin1", 8, 12);
  if (extension === ".mov") return brand === "qt  ";
  return /^(?:isom|iso[0-9]|mp4[12]|avc1|M4V |M4VH|M4VP|dash|MSNV|F4V )$/.test(brand);
}

export async function verifyTaskVideo({ key, size }, extension) {
  const bytes = await readObject(key, { maxBytes: 4096, prefix: true });
  if (!matchesContainer(bytes, extension, size))
    throw fail(400, "视频内容与容器格式不符，请检查文件");
}
