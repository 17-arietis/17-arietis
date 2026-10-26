import { stageNames, taskStatusNames, formatTimecode, pipeline } from "@/lib/workflow.js";

export default function TaskDependencies({ task }) {
  return (
    <div className="workflow-dependencies">
      {[
        ["前序 · 我在等谁", task.dependencies],
        ["后序 · 谁在等我", task.dependents],
      ].map(([label, tasks]) => (
        <div key={label}>
          <strong>{label}</strong>
          {tasks.length ? (
            <ul>
              {tasks.map((item) => (
                <li key={item.id}>
                  <a href={`#task-${item.id}`}>
                    {stageNames[item.stage]} · {item.assignee?.name || "待认领"}
                  </a>
                  <span>
                    {formatTimecode(item.startMs)} —{" "}
                    {formatTimecode(item.endMs)} ·{" "}
                    {taskStatusNames[item.status]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {label.startsWith("前序")
                ? task.stage === pipeline[0][0]
                  ? "翻译无需等待前序。"
                  : "尚无对应前序任务。"
                : "尚无对应后序任务。"}
            </p>
          )}
        </div>
      ))}
      {task.missingRanges.length ? (
        <div>
          <strong>前序未覆盖的时间段</strong>
          <ul>
            {task.missingRanges.map((range) => (
              <li key={range.startMs}>
                {formatTimecode(range.startMs)} — {formatTimecode(range.endMs)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
