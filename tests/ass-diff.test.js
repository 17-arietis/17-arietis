import test from "node:test";
import assert from "node:assert/strict";
import {
  assText,
  parseAss,
  compareAss,
  textDiff,
} from "../src/lib/ass-diff.js";

const ass = (lines) =>
  `[Script Info]\nTitle: Test\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${lines.join("\n")}`;
const line = (start, text, end = start + 1) =>
  `Dialogue: 0,0:00:${String(start).padStart(2, "0")}.00,0:00:${String(end).padStart(2, "0")}.00,Default,,0,0,0,,${text}`;
const diff = (a, b) => compareAss(parseAss(ass(a)), parseAss(ass(b)));

test("ASS text preserves commas, punctuation, whitespace and line breaks while hiding tags and drawings", () => {
  assert.equal(
    assText("{\\i1}你好，world, yes!\\N第二行\\h好"),
    "你好，world, yes!\n第二行\u00a0好",
  );
  assert.equal(assText("{\\p1}m 0 0 l 20 30{\\p0}字幕"), "字幕");
  assert.equal(assText("{\\r\\p1}m 0 0{\\r}文字"), "文字");
  assert.equal(assText("{未闭合"), "{未闭合");
  assert.equal(
    parseAss(ass([line(1, "hello, world  ")])).events[0].text,
    "hello, world  ",
  );
  assert.throws(() => parseAss("not ass"), { status: 400 });
  assert.throws(() => parseAss(ass([line(5, "bad", 1)])), { status: 400 });
});

test("ASS custom field order and CRLF are supported; comments do not become captions", () => {
  const parsed = parseAss(
    "\uFEFF[Events]\r\nFormat: Start, End, Style, Text\r\nComment: 0:00:01.00,0:00:02.00,Default,skip\r\nDialogue: 0:00:01.00,0:00:02.00,Default,Hi, there",
  );
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].text, "Hi, there");
  assert.equal(parsed.events[0].startMs, 1000);
});

test("insertions and deletions do not shift subsequent subtitles", () => {
  const result = diff(
    [line(1, "开场"), line(3, "删掉"), line(5, "今天练习"), line(7, "结束")],
    [line(1, "开场"), line(4, "新增"), line(5, "今天排练"), line(7, "结束")],
  );
  assert.deepEqual(result.counts, {
    modified: 1,
    added: 1,
    removed: 1,
    metadata: 0,
    same: 2,
  });
  assert.deepEqual(result.rows.find((r) => r.kind === "modified").parts, [
    { type: "same", text: "今天" },
    { type: "added", text: "排" },
    { type: "same", text: "练" },
    { type: "removed", text: "习" },
  ]);
});

test("retiming, override tags, vector drawings and style definitions stay out of text counts", () => {
  const result = diff(
    [line(1, "你好"), line(4, "{\\i0}再见"), line(7, "{\\p1}m 0 0")],
    [line(2, "你好"), line(4, "{\\i1}再见"), line(7, "{\\p1}m 2 2")],
  );
  assert.equal(result.counts.metadata, 3);
  assert.equal(result.counts.modified, 0);
  assert.equal(diff([], [line(1, "{\\p1}m 0 0")]).counts.added, 0);
  const a = parseAss(
    ass([line(1, "相同")]) +
      "\n[V4+ Styles]\nFormat: Name, Fontsize\nStyle: Default,20",
  );
  const b = parseAss(
    ass([line(1, "相同")]) +
      "\n[V4+ Styles]\nFormat: Fontsize, Name\nStyle: 24,Default",
  );
  assert.equal(compareAss(a, b).metadata.length, 1);
});

test("range filtering, repeated dialogue and source line reordering remain stable", () => {
  const result = diff(
    [line(1, "嗯"), line(3, "嗯"), line(5, "好")],
    [line(5, "好"), line(3, "嗯"), line(1, "嗯")],
  );
  assert.equal(result.counts.same, 3);
  const parsed = parseAss(ass([line(1, "前"), line(3, "中"), line(5, "后")]));
  assert.equal(
    compareAss(parsed, parsed, { startMs: 3000, endMs: 5000 }).rows.length,
    1,
  );
});

test("character diff reconstructs both texts, including emoji and long-line fallback", () => {
  for (const [a, b] of [
    ["你好😀！明天见", "您好😀，后天见"],
    ["", "增加"],
    ["删除", ""],
    ["x".repeat(1000) + "a", "x".repeat(1000) + "b"],
  ]) {
    const parts = textDiff(a, b);
    assert.equal(
      parts
        .filter((p) => p.type !== "added")
        .map((p) => p.text)
        .join(""),
      a,
    );
    assert.equal(
      parts
        .filter((p) => p.type !== "removed")
        .map((p) => p.text)
        .join(""),
      b,
    );
  }
});
