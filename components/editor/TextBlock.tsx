"use client";
import { useLayoutEffect, useRef } from "react";
import type { TextBlock as TextBlockData } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import { safeRichHTML } from "@/lib/workspace/rich-text";
import BlockActions from "./BlockActions";
import { toggleSummaryAt } from "@/lib/workspace/nested-lists";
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
    const sanitized = safeRichHTML(block.content);
    // Different browser serializations of safe inline styles must not destroy selection.
    if (safeRichHTML(el.innerHTML) !== sanitized) el.innerHTML = sanitized;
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
      onKeyDown={(e) => {
        if (
          !editable ||
          !s.canEdit ||
          e.nativeEvent.isComposing ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey
        )
          return;
        if (e.key === "Tab" && s.richTab(block.id, e.currentTarget, e.shiftKey))
          e.preventDefault();
        else if (
          e.key === "Enter" &&
          !e.shiftKey &&
          s.richEnter(block.id, e.currentTarget)
        )
          e.preventDefault();
      }}
      onClick={(e) => {
        if (!editable || !s.canEdit) return;
        if (toggleSummaryAt(e.currentTarget, e.target, e.clientX)) {
          e.preventDefault();
          s.commitRichText(block.id, e.currentTarget);
          s.rememberRichSelection();
        }
      }}

      onInput={(e) => {
        if (editable) {
          s.commitRichText(block.id, e.currentTarget);
          s.rememberRichSelection();
        }
      }}
      onBlur={(e) => {
        if (editable) s.commitRichText(block.id, e.currentTarget);
      }}
      onPaste={(e) => {
        if (!editable || !s.canEdit) return;
        // The workspace's existing paste handler manages real image files.
        if (
          Array.from(e.clipboardData.items).some((item) =>
            item.type.startsWith("image/"),
          )
        )
          return;
        const html = e.clipboardData.getData("text/html");
        if (!html) return;
        e.preventDefault();
        const clean = safeRichHTML(html);
        if (clean) document.execCommand("insertHTML", false, clean);
        else
          document.execCommand(
            "insertText",
            false,
            e.clipboardData.getData("text/plain"),
          );
        s.commitRichText(block.id, e.currentTarget);
        s.rememberRichSelection();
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
