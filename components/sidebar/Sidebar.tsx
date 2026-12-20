"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import NotespacePicker from "./NotespacePicker";
import TreeView from "./TreeView";
export default function Sidebar() {
  const s = useWorkspace();
  return (
    <aside
      id="sidebar"
      className={
        "sidebar" +
        (s.rail ? " rail" : "") +
        (s.mobileOpen ? " mobile-open" : "")
      }
    >
      <div className="sidebar-header">
        <div className="brand-group">
          <div className="brand-badge">
            <Icon name="brand" size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">Kumpi Vengroth</div>
            <div className="brand-subtitle">SE 3rd Year · Study Hub</div>
          </div>
        </div>
        <div className="header-icon-group">
          <button
            type="button"
            id="btn-collapse-sidebar"
            className="icon-btn"
            title="Collapse / Expand Sidebar"
            onClick={() => s.toggleRail()}
          >
            <Icon
              id="rail-toggle-icon"
              name={s.rail ? "railOpen" : "rail"}
              size={16}
              stroke={2.4}
            />
          </button>
          <button
            type="button"
            className="icon-btn mobile-close-btn mobile-close-only"
            title="Close Sidebar"
            onClick={() => s.setMobile(false)}
          >
            <Icon name="close" size={16} stroke={2.4} />
          </button>
        </div>
      </div>

          <button
        type="button"
        className={"sm-nav" + (s.view === "self-manage" ? " active" : "")}
        onClick={() => s.openSelfManage()}
        disabled={!s.canEdit}
        title="Self Manage"
        aria-current={s.view === "self-manage" ? "page" : undefined}
      >
        <Icon name="check" size={17} />
        <span>Self Manage</span>
      </button>

      
      <div className="sidebar-controls">
        <NotespacePicker />
        <div className="search-wrap">
          <Icon name="search" className="search-ico" size={14} stroke={2.3} />
          <input
            id="search-input"
            type="text"
            className="search-input"
            placeholder="Search lessons, code, tags..."
            value={s.search}
            onChange={(e) => s.setSearch(e.target.value)}
          />
          <button
            type="button"
            id="clear-search-btn"
            className={"clear-search-btn" + (s.search.trim() ? " visible" : "")}
            title="Clear Search"
            onClick={() => s.setSearch("")}
          >
            <Icon name="clear" size={14} stroke={2.4} />
          </button>
        </div>
        <div className="create-btns-grid">
          <button
            type="button"
            className="btn-folder-add"
            title="Create Top-Level Folder"
            onClick={() => s.openNode(null, "folder")}
          >
            <Icon name="folderPlus" size={14} stroke={2.4} />
            <span className="btn-label">+ Folder</span>
          </button>
          <button
            type="button"
            className="btn-page-add"
            title="Create Root Lesson Page"
            onClick={() => s.openNode(null, "page")}
          >
            <Icon name="pagePlus" size={14} stroke={2.4} color="#38bdf8" />
            <span className="btn-label">+ Page</span>
          </button>
        </div>
      </div>
      <TreeView />
      <div className="sidebar-footer">
        <div className="storage-row">
          <div className="storage-indicator">
            <span className="status-dot" />
            <span id="storage-status" className="storage-text">
              {s.storageStatus}
            </span>
          </div>
          <button
            type="button"
            className="reset-demo-btn"
            onClick={() => s.resetDemo()}
          >
            Reset Demo
          </button>
        </div>
        <div className="io-buttons">
          <button
            type="button"
            className="io-btn"
            title={
              s.view === "self-manage"
                ? "Export Self Manage JSON"
                : "Export Active Notespace as JSON"
            }
            onClick={() => void s.exportJSON()}
          >
            <Icon name="export" size={14} stroke={2.4} color="#818cf8" />
            <span className="io-label">Export JSON</span>
          </button>
          <label className="io-btn" title="Import Notespace or Self Manage JSON">
            <Icon name="import" size={14} stroke={2.4} color="#34d399" />
            <span className="io-label">Import JSON</span>
            <input
              type="file"
              id="import-file-input"
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void s.importJSON(f);
                e.target.value = "";
              }}
              style={{ display: "none" }}
            />
          </label>
        </div>
        <button
          type="button"
          id="sidebar-github-sync-btn"
          className={
            "sidebar-sync-btn" + (s.view === "github-sync" ? " active" : "")
          }
          title="Open Sync to GitHub Webpage"
          onClick={() => s.toggleSync()}
        >
          <Icon name="github" size={14} />
          <span className="io-label">Sync to GitHub</span>
        </button>
      </div>
    </aside>
  );
}
