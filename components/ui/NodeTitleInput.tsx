"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceNode } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";

export default function NodeTitleInput({
  node,
  color,
}: {
  node: WorkspaceNode;
  color: string;
}) {
  const s = useWorkspace(),
    [draft, setDraft] = useState<string | null>(null);
  const cancel = useRef(false);
  useEffect(() => () => s.endTitleEdit(node.id), [s, node.id]);
  const error = draft !== null ? s.titleError(node, draft) : "";
  return (
    <>
      <input
        id={node.type === "page" ? "page-title-input" : undefined}
        type="text"
        className="title-field"
        style={{ color }}
        readOnly={!s.canEdit}
        value={draft ?? node.title}
        aria-label={node.type === "page" ? "Lesson title" : "Folder name"}
        aria-invalid={!!error}
        aria-describedby={error ? "title-name-error" : undefined}
        onFocus={() => {
          if (s.canEdit) {
            s.beginTitleEdit(node.id);
            setDraft(node.title);
            if (node.type === "page") s.setActiveBlock("PAGE_TITLE");
          }
        }}
        onChange={(e) => {
          if (!s.canEdit) return;
          if (draft === null) s.beginTitleEdit(node.id);
          const value = e.target.value;
          setDraft(value);
          s.markTitleDraft(node.id, value !== node.title);
        }}
        onBlur={(e) => {
          if (
            !cancel.current &&
            draft !== null &&
            s.activeNodeId === node.id &&
            s.canEdit
          )
            s.setTitle(e.currentTarget.value);
          cancel.current = false;
          s.endTitleEdit(node.id);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            cancel.current = true;
            e.currentTarget.blur();
          } else if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        placeholder={
          node.type === "page" ? "Lesson Title..." : "Folder Name..."
        }
      />
      {error && (
        <p id="title-name-error" className="name-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
