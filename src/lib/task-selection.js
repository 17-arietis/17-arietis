import { hasRange, overlaps } from "./workflow.js";

// Only assigned timing tasks constrain proofreading; unclaimed gaps stay free.
export function coverTimingTasks(range, tasks) {
  const result = { ...range };
  if (!hasRange(result)) return result;
  const timing = tasks.filter(
    (task) => task.stage === "timing" && task.userId && hasRange(task),
  );
  // Repeat for overlapping legacy tasks so expansion never leaves a partial task.
  let changed;
  do {
    changed = false;
    for (const task of timing) {
      if (!overlaps(result, task)) continue;
      const startMs = Math.min(result.startMs, Number(task.startMs));
      const endMs = Math.max(result.endMs, Number(task.endMs));
      if (startMs !== result.startMs || endMs !== result.endMs) {
        Object.assign(result, { startMs, endMs });
        changed = true;
      }
    }
  } while (changed);
  return result;
}

export function proofreadingDragRange(anchorMs, currentMs, durationMs, tasks) {
  // Round inward first: rounding outward could accidentally claim a neighbouring
  // task when the pointer is still inside an unclaimed gap.
  const startMs = Math.max(
    0,
    Math.min(durationMs, Math.ceil(Math.min(anchorMs, currentMs))),
  );
  const endMs = Math.max(
    startMs,
    Math.min(durationMs, Math.floor(Math.max(anchorMs, currentMs))),
  );
  return coverTimingTasks({ startMs, endMs }, tasks);
}
