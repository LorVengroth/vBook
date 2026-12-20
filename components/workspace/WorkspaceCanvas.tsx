"use client";
import { useState } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import FolderView from "./FolderView";
import LessonPage from "@/components/editor/LessonPage";
import GitHubSyncPage from "@/components/sync/GitHubSyncPage";
import SelfManage from "@/components/self-manage/SelfManage";
export default function WorkspaceCanvas() {
  const s = useWorkspace(),
    [dragging, setDragging] = useState(false),
    n = s.activeNode;
  return (
    <div
      id="workspace-scroll"
      className={
        "workspace-scroll" + (s.view === "self-manage" ? " sm-scroll" : "")
      }
      onDragOver={(e) => {
        if (
          s.canEdit &&
          s.view === "workspace" &&
          s.activePage?.blocks &&
          Array.from(e.dataTransfer.types).includes("Files")
        ) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (s.canEdit && s.view === "workspace" && s.activePage?.blocks) {
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files).filter((f) =>
            f.type.startsWith("image/"),
          );
          for (const f of files) void s.insertImage(f);
        }
      }}
    >
      <div
        id="drop-overlay"
        className={"drop-overlay" + (dragging ? " open" : "")}
      >
        <div className="drop-card">
          <Icon
            name="image"
            size={36}
            stroke={2.2}
            color="#818cf8"
            style={{ marginBottom: 8 }}
          />
          <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>
            Drop image to insert into lesson
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
            Automatically compressed for fast local storage
          </div>
        </div>
      </div>
      <div
        id="page-container"
        className={
          "page-canvas" + (s.view === "self-manage" ? " sm-canvas" : "")
        }
      >
        {s.loading ? (
          <div className="empty-box">Loading workspace…</div>
        ) : s.startupError ? (
          <div className="empty-box">
            {s.startupError}
            <p>
              <button
                type="button"
                className="btn-page-add"
                onClick={() => location.reload()}
              >
                Retry
              </button>
            </p>
          </div>
        ) : s.view === "github-sync" ? (
          <GitHubSyncPage />
        ) : s.view === "self-manage" ? (
          <SelfManage />
        ) : n?.type === "page" ? (
          <LessonPage key={n.id} page={n} />
        ) : (
          <FolderView
            key={n?.id || s.activeNotespaceId}
            folder={n?.type === "folder" ? n : undefined}
          />
        )}
      </div>
    </div>
  );
}
