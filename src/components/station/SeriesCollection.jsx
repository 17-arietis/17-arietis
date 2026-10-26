"use client";

import { SeriesCard } from "../shared/ResourceCards.jsx";
import useResourceEditor from "./useResourceEditor.jsx";

export default function SeriesCollection({ groups, term, canEdit, onSaveSeries }) {
  const { edit, editor } = useResourceEditor({ onSaveSeries });
  return (
    <section aria-label="系列">
      <div className="station-section-title">
        <h2>按系列慢慢看 <small>SERIES</small></h2>
        <span>共 {groups.length} 个系列</span>
      </div>
      {groups.length ? (
        <div className="station-series-list">
          {groups.map((item) => <SeriesCard key={item.id} series={item} onEdit={canEdit ? (item) => edit("series", item) : undefined} />)}
        </div>
      ) : (
        <div className="station-empty">
          <h3>{term ? "没有找到匹配的系列" : "新的系列正在准备中"}</h3>
          <p>{term ? "换一个名称或关键词试试。" : "新系列发布后，会在这里与你相遇。"}</p>
        </div>
      )}
      {editor}
    </section>
  );
}
