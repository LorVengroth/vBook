"use client";
import { useLayoutEffect, useRef } from "react";
import type { TextBlock as TextBlockData } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import { safeRichHTML } from "@/lib/workspace/rich-text";
import BlockActions from "./BlockActions";
export default function TextBlock({
  block,
  index,
  total,
}: {
  block: TextBlockData;
  index: number;
  total: number;
}) {
  const s = useWorkspace(),
    ref = useRef<HTMLDivElement>(null),
    editable = s.mode === "edit";
  // Keep browser selection/caret intact. Never replace contenteditable HTML on its own input event.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.innerHTML !== block.content)
      el.innerHTML = safeRichHTML(block.content);
  }, [block.id, block.content, editable]);
  const editor = (
    <div
      key={editable ? "edit" : "preview"}
      ref={ref}
      id={editable ? "block-editor-" + block.id : undefined}
      className="rich-editor"
      contentEditable={editable && s.canEdit ? true : undefined}
      suppressContentEditableWarning
      data-placeholder={
        editable ? "Write or paste review notes here..." : undefined
      }
      style={{
        fontSize: block.fontSize || "16px",
        color: block.color || "#e2e8f0",
      }}
      onFocus={() => editable && s.setActiveBlock(block.id)}
      onInput={(e) => {
        if (editable)
          s.updateBlock(block.id, { content: e.currentTarget.innerHTML });
      }}
      onBlur={(e) => {
        if (editable) {
          const sanitized = safeRichHTML(e.currentTarget.innerHTML);
          if (sanitized !== e.currentTarget.innerHTML) {
            e.currentTarget.innerHTML = sanitized;
            s.updateBlock(block.id, { content: sanitized });
          }
        }
      }}
    />
  );
  return editable ? (
    <div
      className={
        "block-item editable-block text-note-block" +
        (s.activeBlockId === block.id ? " selected" : "")
      }
    >
      {editor}
      <BlockActions id={block.id} index={index} total={total} />
    </div>
  ) : (
    editor
  );
}
