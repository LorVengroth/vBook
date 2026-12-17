"use client";
import { useState } from "react";
import NodeTitleInput from "@/components/ui/NodeTitleInput";
import { BLOCK_DRAG_TYPE } from "./BlockActions";
import type { PageNode } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import BackButton from "@/components/workspace/BackButton";
import TextBlock from "./TextBlock";
import CodeBlock from "./CodeBlock";
import ImageBlock from "./ImageBlock";
import InsertButtons from "./InsertButtons";
export default function LessonPage({ page }: { page: PageNode }) {
  const s = useWorkspace(),
    edit = s.mode === "edit";
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    after: boolean;
  } | null>(null);
  if (!page.blocks)
    return (
      <div className="empty-box">
        {s.pageError ? (
          <>
            {s.pageError}
            <p>
              <button
                type="button"
                className="btn-page-add"
                onClick={() => void s.loadActivePage()}
              >
                Retry
              </button>
            </p>
          </>
        ) : (
          "Loading page…"
        )}
      </div>
    );
  return (
    <>
      <div className="doc-head">
        <BackButton />
        <div className="doc-meta-top">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className={"pill-badge " + (edit ? "page" : "read")}>
              {edit ? "Lesson Page" : "Read View"}
            </span>
            <span style={{ fontSize: 11, color: "#64748b" }}>
              Updated: {page.updatedAt || "Today"}
            </span>
          </div>
          {edit && (
            <span
              className="paste-tip"
              style={{ fontSize: 11, color: "#64748b" }}
            >
              Paste screenshot: <span className="kbd-tag">Ctrl+V</span>
            </span>
          )}
        </div>
        {edit ? (
          <>
            <NodeTitleInput node={page} color={page.titleColor || "#818cf8"} />
            <input
              type="text"
              className="subtitle-field"
              readOnly={!s.canEdit}
              value={page.subtitle || ""}
              onChange={(e) => s.setSubtitle(e.target.value)}
              placeholder="Add a brief summary, key concepts, or tags..."
            />
          </>
        ) : (
          <>
            <h1
              style={{
                fontSize: 28,
                fontWeight: 700,
                color: page.titleColor || "#818cf8",
                marginBottom: 6,
              }}
            >
              {page.title}
            </h1>
            {page.subtitle && (
              <p style={{ fontSize: 14, color: "#94a3b8" }}>{page.subtitle}</p>
            )}
          </>
        )}
      </div>
      <div className="blocks-stack" onDragEnd={() => setDropTarget(null)}>
        {page.blocks.map((b, index) => (
          <div
            key={b.id}
            data-block-id={b.id}
            className={
              "block-slot" +
              (dropTarget?.id === b.id
                ? dropTarget.after
                  ? " drop-after"
                  : " drop-before"
                : "")
            }
            onPointerDownCapture={() => {
              if (edit && s.canEdit && s.activeBlockId !== b.id)
                s.setActiveBlock(b.id);
            }}
            onFocusCapture={() => {
              if (edit && s.canEdit && s.activeBlockId !== b.id)
                s.setActiveBlock(b.id);
            }}
            onDragOver={(e) => {
              if (
                !edit ||
                !s.canEdit ||
                !Array.from(e.dataTransfer.types).includes(BLOCK_DRAG_TYPE)
              )
                return;
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "move";
              const r = e.currentTarget.getBoundingClientRect();
              const after = e.clientY >= r.top + r.height / 2;
              setDropTarget((old) =>
                old?.id === b.id && old.after === after
                  ? old
                  : { id: b.id, after },
              );
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setDropTarget((old) => (old?.id === b.id ? null : old));
            }}
            onDrop={(e) => {
              if (!Array.from(e.dataTransfer.types).includes(BLOCK_DRAG_TYPE))
                return;
              e.preventDefault();
              e.stopPropagation();
              setDropTarget(null);
              if (!edit || !s.canEdit) return;
              const r = e.currentTarget.getBoundingClientRect();
              s.reorderBlock(
                e.dataTransfer.getData(BLOCK_DRAG_TYPE),
                b.id,
                e.clientY >= r.top + r.height / 2,
              );
            }}
          >
            {b.type === "text" ? (
              <TextBlock block={b} index={index} total={page.blocks!.length} />
            ) : b.type === "code" ? (
              <CodeBlock block={b} index={index} total={page.blocks!.length} />
            ) : (
              <ImageBlock block={b} index={index} total={page.blocks!.length} />
            )}
          </div>
        ))}
      </div>
      {edit && <InsertButtons bottom />}
    </>
  );
}
