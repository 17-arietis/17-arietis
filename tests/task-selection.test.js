import test from "node:test";
import assert from "node:assert/strict";
import { coverTimingTasks, proofreadingDragRange } from "../src/lib/task-selection.js";

const timing = (startMs, endMs, userId = "member") => ({
  stage: "timing", startMs, endMs, userId,
});
const tasks = [timing(0, 125500), timing(180250, 300750), timing(360000, 480000, null)];
const drag = (start, end, ranges = tasks) => proofreadingDragRange(start, end, 600000, ranges);

test("partial timing selection expands to exact full task, including milliseconds", () => {
  assert.deepEqual(drag(45000, 90000), { startMs: 0, endMs: 125500 });
  assert.deepEqual(drag(200000, 250000), { startMs: 180250, endMs: 300750 });
});

test("forward and backward selections cover multiple timing tasks", () => {
  const expected = { startMs: 0, endMs: 300750 };
  assert.deepEqual(drag(40000, 220000), expected);
  assert.deepEqual(drag(220000, 40000), expected);
});

test("unclaimed gaps and unassigned timing tasks remain freely selectable", () => {
  assert.deepEqual(drag(140000, 160000), { startMs: 140000, endMs: 160000 });
  assert.deepEqual(drag(390000, 420000), { startMs: 390000, endMs: 420000 });
  assert.deepEqual(drag(20000, 40000, []), { startMs: 20000, endMs: 40000 });
});

test("gap endpoints stay free when the other endpoint overlaps timing", () => {
  assert.deepEqual(drag(140000, 220000), { startMs: 140000, endMs: 300750 });
  assert.deepEqual(drag(90000, 160000), { startMs: 0, endMs: 160000 });
});

test("touching a boundary does not pull in the adjacent task", () => {
  assert.deepEqual(coverTimingTasks({ startMs: 125500, endMs: 180250 }, tasks),
    { startMs: 125500, endMs: 180250 });
  assert.deepEqual(drag(125501, 180249), { startMs: 125501, endMs: 180249 });
  assert.deepEqual(drag(180250, 200000), { startMs: 180250, endMs: 300750 });
  assert.deepEqual(drag(90000, 125500), { startMs: 0, endMs: 125500 });
  assert.deepEqual(drag(0, 60000, [timing(0, 60000), timing(60000, 120000)]),
    { startMs: 0, endMs: 60000 });
});

test("manual selections cover tasks without rounding free endpoints", () => {
  assert.deepEqual(coverTimingTasks({ startMs: 150000, endMs: 240000 }, tasks),
    { startMs: 150000, endMs: 300750 });
  assert.deepEqual(coverTimingTasks({ startMs: null, endMs: 240000 }, tasks),
    { startMs: null, endMs: 240000 });
});

test("overlapping legacy tasks expand transitively regardless of order", () => {
  assert.deepEqual(drag(1000, 2000, [timing(50000, 90000), timing(0, 60000)]),
    { startMs: 0, endMs: 90000 });
});

test("short gaps stay valid and selection stays within video bounds", () => {
  assert.deepEqual(drag(130100, 130200), { startMs: 130100, endMs: 130200 });
  assert.deepEqual(drag(-100, 700000, []), { startMs: 0, endMs: 600000 });
});
