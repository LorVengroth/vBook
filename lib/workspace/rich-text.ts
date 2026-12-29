"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import Breadcrumbs from "./Breadcrumbs";
import { FocusIndicator } from "@/components/self-manage/SelfManage";
export default function Topbar({
  paperTheme,
  onTogglePaperTheme,
}: {
  paperTheme: "dark" | "light";
  onTogglePaperTheme: () => void;
}) {
  const s = useWorkspace(),
    isSync = s.view === "github-sync",
    page = s.view === "workspace" && s.activeNode?.type === "page",
    overview = s.view === "workspace" && !page;
  return (
    <header className={"topbar" + (overview ? " overview-topbar" : "")}>
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn mobile-menu-btn"
          title="Open Sidebar"
          onClick={() => s.setMobile(true)}
        >
          <Icon name="menu" size={16} stroke={2.4} />
        </button>
        <Breadcrumbs />
      </div>
      <div className="topbar-right">
        <FocusIndicator />
        {page && (
          <button
            type="button"
            className="paper-theme-toggle"
            aria-label={
              paperTheme === "dark"
                ? "Switch to light mode"
                : "Switch to dark mode"
            }
            title={
              paperTheme === "dark"
                ? "Switch to light mode"
                : "Switch to dark mode"
            }
            aria-pressed={paperTheme === "light"}
            onClick={onTogglePaperTheme}
          >
            <span aria-hidden="true">{paperTheme === "dark" ? "☾" : "☀"}</span>
            <span>{paperTheme === "dark" ? "Dark" : "Light"}</span>
          </button>
        )}

        <span
          id="last-saved-label"
          className={
            "saved-label" + (s.storageStatus === "Saved" ? " is-saved" : "")
          }
        >
          {s.storageStatus === "Saved" ? "Auto-saved" : s.storageStatus}
        </span>
        <div
          id="mode-toggle-group"
          className="mode-switch"
          style={{ display: !isSync && page ? "inline-flex" : "none" }}
        >
          <button
            type="button"
            id="btn-mode-edit"
            className={"mode-btn" + (s.mode === "edit" ? " active" : "")}
            onClick={() => s.setMode("edit")}
          >
            <Icon name="edit" size={13} />
            <span>Edit</span>
          </button>
          <button
            type="button"
            id="btn-mode-preview"
            className={"mode-btn" + (s.mode === "preview" ? " active" : "")}
            onClick={() => s.setMode("preview")}
          >
            <Icon name="eye" size={13} />
            <span>Read View</span>
          </button>
        </div>
        <div
          id="folder-header-actions"
          className={"folder-hdr-actions" + (overview ? " open" : "")}
        >
          <button
            type="button"
            className="hdr-folder-btn"
            onClick={() => s.openNode(s.activeNodeId, "folder")}
          >
            <Icon name="folderPlus" size={13} stroke={2.4} />
            <span>+ Folder</span>
          </button>
          <button
            type="button"
            className="hdr-page-btn"
            onClick={() => s.openNode(s.activeNodeId, "page")}
          >
            <Icon name="pagePlus" size={13} stroke={2.4} />
            <span>+ Page</span>
          </button>
        </div>
        <button
          type="button"
          id="topbar-github-sync-btn"
          className={"topbar-sync-btn" + (isSync ? " active" : "")}
          title="Sync & Replace JSON on GitHub"
          onClick={() => s.toggleSync()}
        >
          <Icon name="github" size={14} />
          <span id="topbar-sync-btn-text" className="topbar-sync-label">
            {isSync ? "Back to Notespace" : "Sync to GitHub"}
          </span>
        </button>
      </div>
    </header>
  );
}
