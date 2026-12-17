"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { FolderNode } from "@/types/workspace";
import FolderGrid from "./FolderGrid";
import BackButton from "./BackButton";
import NodeTitleInput from "@/components/ui/NodeTitleInput";
export default function FolderView({ folder }: { folder?: FolderNode }) {
  const s = useWorkspace(),
    items = folder ? folder.children : s.tree,
    folders = items.filter((n) => n.type === "folder").length,
    pages = items.length - folders;
  const empty = (
    <div className="empty-box">
      <div
        style={{
          fontSize: folder ? 14 : 15,
          fontWeight: folder ? 600 : 700,
          color: folder ? "#e2e8f0" : "#fff",
          marginBottom: 6,
        }}
      >
        {folder
          ? "This folder is empty"
          : "No folders or pages in this Notespace"}
      </div>
      <p
        style={{
          fontSize: 12,
          color: folder ? "#64748b" : "#94a3b8",
          marginBottom: 16,
        }}
      >
        {folder
          ? "Add sub-folders or create lesson pages inside this folder."
          : "Create a folder or lesson page to start taking notes."}
      </p>
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          className={folder ? "hdr-folder-btn" : "btn-folder-add"}
          onClick={() => s.openNode(folder?.id || null, "folder")}
        >
          + Folder
        </button>
        <button
          type="button"
          className={folder ? "hdr-page-btn" : "btn-page-add"}
          onClick={() => s.openNode(folder?.id || null, "page")}
        >
          + Page
        </button>
      </div>
    </div>
  );
  return (
    <div className="folder-overview">
      <div className="doc-head overview-head">
        {folder && <BackButton />}
        {folder ? (
          <NodeTitleInput node={folder} color="#ffffff" />
        ) : (
          <h1
            className="title-field"
            style={{ color: "#ffffff", cursor: "default" }}
          >
            {s.currentNs?.name || "My Review"}
          </h1>
        )}
        <p className="overview-count">
          {folders} folder{folders === 1 ? "" : "s"} · {pages} page
          {pages === 1 ? "" : "s"}
        </p>
      </div>
      {items.length ? <FolderGrid items={items} /> : empty}
    </div>
  );
}
