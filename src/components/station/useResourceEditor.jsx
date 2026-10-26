"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";

const ResourceEditor = dynamic(() => import("./team/ResourceEditor.jsx"));

export default function useResourceEditor({ series = [], onSaveSeries, onSaveVideo }) {
  const [editor, setEditor] = useState(null);
  const focusReturn = useRef(null);
  function edit(kind, item) {
    focusReturn.current = document.activeElement;
    setEditor({ kind, item, open: true });
  }
  return {
    edit,
    editor: editor ? (
      <ResourceEditor
        key={editor.kind + "-" + editor.item.id}
        kind={editor.kind}
        item={editor.item}
        series={series}
        open={editor.open}
        onSave={editor.kind === "series" ? onSaveSeries : onSaveVideo}
        onClose={() => setEditor((current) => ({ ...current, open: false }))}
        afterClose={() => {
          setEditor(null);
          if (focusReturn.current?.isConnected) focusReturn.current.focus();
        }}
      />
    ) : null,
  };
}
