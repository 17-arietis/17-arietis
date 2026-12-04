import { fail } from "./errors.js";

const MAX_EVENTS = 3000;

function timestamp(value) {
  const match = /^(\d+):([0-5]\d):([0-5]\d)\.(\d{1,3})$/.exec(value.trim());
  if (!match) throw fail(400, "ASS 包含无效时间码");
  return (
    Number(match[1]) * 3600000 +
    Number(match[2]) * 60000 +
    Number(match[3]) * 1000 +
    Number(match[4].padEnd(3, "0"))
  );
}

// Text is the last ASS field and may itself contain commas.
function fields(value, format) {
  const values = value.split(",");
  if (values.length < format.length) throw fail(400, "ASS 字段不完整");
  return Object.fromEntries(
    format.map((key, index) => [
      key,
      index === format.length - 1
        ? values.slice(index).join(",")
        : values[index].trim(),
    ]),
  );
}

export function assText(raw) {
  let drawing = false;
  return raw
    .split(/(\{[^}]*\})/g)
    .map((part) => {
      if (/^\{[^}]*\}$/.test(part)) {
        for (const match of part.matchAll(/\\(?:p(\d+)|r[^\\}]*)/g))
          drawing = match[1] ? Number(match[1]) > 0 : false;
        return "";
      }
      return drawing
        ? ""
        : part.replace(/\\[Nn]/g, "\n").replace(/\\h/g, "\u00a0");
    })
    .join("");
}

export function parseAss(source) {
  let section = "",
    format = null,
    hasEvents = false;
  const events = [],
    metadata = {};
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const heading = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (heading) {
      section = heading[1].toLowerCase();
      format = null;
      hasEvents ||= section === "events";
      continue;
    }
    if (!line.trim() || /^\s*;/.test(line)) continue;
    const match = /^\s*([^:]+):\s?(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].trim().toLowerCase(),
      value = match[2];
    if (key === "format") {
      format = value
        .toLowerCase()
        .split(",")
        .map((v) => v.trim());
      continue;
    }
    if (section === "events" && key === "dialogue") {
      if (
        !format ||
        !["start", "end", "text"].every((k) => format.includes(k)) ||
        format.at(-1) !== "text"
      )
        throw fail(400, "ASS Events 缺少有效 Format（Text 须为最后一列）");
      const data = fields(value, format);
      const startMs = timestamp(data.start),
        endMs = timestamp(data.end);
      if (endMs < startMs)
        throw fail(400, `ASS 第 ${index + 1} 行结束时间早于开始时间`);
      const { start, end, text: raw, ...attributes } = data;
      events.push({
        line: index + 1,
        startMs,
        endMs,
        text: assText(raw),
        raw,
        attributes: Object.fromEntries(
          Object.entries(attributes).sort(([a], [b]) => a.localeCompare(b)),
        ),
      });
    } else if (section === "script info") {
      metadata[`脚本 · ${key}`] = value.trim();
    } else if (
      ["v4+ styles", "v4 styles"].includes(section) &&
      key === "style" &&
      format
    ) {
      const style = fields(value, format);
      metadata[`样式 · ${style.name || "未命名"}`] = JSON.stringify(
        Object.fromEntries(
          Object.entries(style).sort(([a], [b]) => a.localeCompare(b)),
        ),
      );
    }
  }
  if (!hasEvents) throw fail(400, "文件不是有效 ASS 字幕：缺少 Events 段");
  // Stable chronological order handles editor-side line reordering without a false text diff.
  events.sort(
    (a, b) => a.startMs - b.startMs || a.endMs - b.endMs || a.line - b.line,
  );
  return { events, metadata };
}

export function textDiff(before, after) {
  const a = Array.from(before),
    b = Array.from(after);
  const parts = [];
  function push(type, text) {
    if (!text) return;
    if (parts.at(-1)?.type === type) parts.at(-1).text += text;
    else parts.push({ type, text });
  }
  // Bound memory for unusually long signs or malformed dialogue lines.
  if (a.length * b.length > 250000) {
    let start = 0,
      end = 0;
    while (start < Math.min(a.length, b.length) && a[start] === b[start])
      start++;
    while (
      end < Math.min(a.length, b.length) - start &&
      a[a.length - 1 - end] === b[b.length - 1 - end]
    )
      end++;
    push("same", a.slice(0, start).join(""));
    push("removed", a.slice(start, a.length - end).join(""));
    push("added", b.slice(start, b.length - end).join(""));
    push("same", a.slice(a.length - end).join(""));
    return parts;
  }
  const width = b.length + 1,
    table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i * width + j] =
        a[i] === b[j]
          ? 1 + table[(i + 1) * width + j + 1]
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push("same", a[i++]);
      j++;
    } else if (
      i < a.length &&
      (j === b.length || table[(i + 1) * width + j] >= table[i * width + j + 1])
    )
      push("removed", a[i++]);
    else push("added", b[j++]);
  }
  return parts;
}

function pairingCost(a, b) {
  if (a.text === b.text && a.text) return 0;
  if (a.startMs === b.startMs && a.endMs === b.endMs) return 0.4;
  if (a.startMs < b.endMs && b.startMs < a.endMs) return 0.9;
  return 2.1; // Unrelated lines are safer as an addition and deletion.
}

export function compareAss(before, after, range) {
  const inRange = (e) =>
    !range || (e.startMs < range.endMs && e.endMs > range.startMs);
  const a = before.events.filter(inRange),
    b = after.events.filter(inRange);
  if (a.length > MAX_EVENTS || b.length > MAX_EVENTS)
    throw fail(400, "对比范围内字幕超过 3000 句，请缩小任务时间范围后重试");
  const width = b.length + 1;
  const costs = new Float32Array((a.length + 1) * width);
  const direction = new Uint8Array(costs.length);
  for (let i = a.length; i >= 0; i--)
    for (let j = b.length; j >= 0; j--) {
      if (i === a.length) {
        costs[i * width + j] = b.length - j;
        direction[i * width + j] = 2;
      } else if (j === b.length) {
        costs[i * width + j] = a.length - i;
        direction[i * width + j] = 1;
      } else {
        const pair = pairingCost(a[i], b[j]) + costs[(i + 1) * width + j + 1];
        const remove = 1 + costs[(i + 1) * width + j],
          add = 1 + costs[i * width + j + 1];
        const best = Math.min(pair, remove, add);
        costs[i * width + j] = best;
        direction[i * width + j] = best === pair ? 0 : best === remove ? 1 : 2;
      }
    }
  const rows = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    const move = direction[i * width + j];
    const old = move === 2 ? null : a[i++],
      current = move === 1 ? null : b[j++];
    const textChanged = old?.text !== current?.text;
    const timeChanged =
      !!old &&
      !!current &&
      (old.startMs !== current.startMs || old.endMs !== current.endMs);
    const styleChanged =
      !!old &&
      !!current &&
      (JSON.stringify(old.attributes) !== JSON.stringify(current.attributes) ||
        (!textChanged && old.raw !== current.raw) ||
        JSON.stringify(old.raw.match(/\{[^}]*\}/g)) !==
          JSON.stringify(current.raw.match(/\{[^}]*\}/g)));
    const kind = !old
      ? current.text
        ? "added"
        : "metadata"
      : !current
        ? old.text
          ? "removed"
          : "metadata"
        : textChanged
          ? "modified"
          : timeChanged || styleChanged
            ? "metadata"
            : "same";
    rows.push({
      before: old,
      after: current,
      kind,
      timeChanged,
      styleChanged,
      parts: textChanged
        ? textDiff(old?.text || "", current?.text || "")
        : [{ type: "same", text: current.text }],
    });
  }
  const metadata = [
    ...new Set([
      ...Object.keys(before.metadata),
      ...Object.keys(after.metadata),
    ]),
  ]
    .filter((key) => before.metadata[key] !== after.metadata[key])
    .map((key) => ({
      key,
      before: before.metadata[key] ?? "（无）",
      after: after.metadata[key] ?? "（无）",
    }));
  return {
    rows,
    metadata,
    counts: Object.fromEntries(
      ["modified", "added", "removed", "metadata", "same"].map((kind) => [
        kind,
        rows.filter((r) => r.kind === kind).length,
      ]),
    ),
  };
}
