"use client";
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
            <input
              id="page-title-input"
              type="text"
              className="title-field"
              style={{ color: page.titleColor || "#818cf8" }}
              readOnly={!s.canEdit}
              value={page.title}
              onFocus={() => s.setActiveBlock("PAGE_TITLE")}
              onChange={(e) => s.setTitle(e.target.value)}
              placeholder="Lesson Title..."
            />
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
      <div className="blocks-stack">
        {page.blocks.map((b, index) =>
          b.type === "text" ? (
            <TextBlock
              key={b.id}
              block={b}
              index={index}
              total={page.blocks!.length}
            />
          ) : b.type === "code" ? (
            <CodeBlock
              key={b.id}
              block={b}
              index={index}
              total={page.blocks!.length}
            />
          ) : (
            <ImageBlock
              key={b.id}
              block={b}
              index={index}
              total={page.blocks!.length}
            />
          ),
        )}
      </div>
      {edit && <InsertButtons bottom />}
    </>
  );
}
