"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { WorkspaceController } from "@/lib/workspace/controller";
import { matches } from "@/lib/workspace/tree";
import type { WorkspaceNode } from "@/types/workspace";
import { Icon } from "@/components/ui/Icon";
function TreeNode({
  node,
  depth,
  store: s,
}: {
  node: WorkspaceNode;
  depth: number;
  store: WorkspaceController;
}) {
  const isFolder = node.type === "folder",
    expanded = !!s.search || (isFolder && node.expanded),
    active = s.view === "workspace" && node.id === s.activeNodeId;
  return (
    <div>
      <div
        className={
          "tree-row" +
          (active ? (isFolder ? " active-folder" : " active-page") : "")
        }
        style={{ paddingLeft: depth * 14 + 8 }}
        title={node.title}
      >
        <div className="tree-row-left" onClick={() => s.selectNode(node.id)}>
          {isFolder ? (
            <button
              type="button"
              className="tree-chevron-btn"
              title={expanded ? "Collapse Folder" : "Expand Folder"}
              onClick={(e) => {
                e.stopPropagation();
                s.toggleFolder(node);
              }}
            >
              <Icon name={expanded ? "down" : "right"} size={13} stroke={2.4} />
            </button>
          ) : (
            <span className="tree-leaf-spacer" />
          )}
          <Icon
            name={isFolder ? "folder" : "lesson"}
            size={14}
            color={
              isFolder
                ? active
                  ? "#fde68a"
                  : "#fbbf24"
                : active
                  ? "#818cf8"
                  : "#38bdf8"
            }
          />
          <span className="tree-title-text">{node.title || "Untitled"}</span>
        </div>
        <div className="tree-row-actions">
          {isFolder && (
            <>
              <button
                type="button"
                className="tree-act-btn amber"
                title="Add Sub-Folder Inside"
                onClick={() => s.openNode(node.id, "folder")}
              >
                <Icon name="folderPlus" size={12} />
              </button>
              <button
                type="button"
                className="tree-act-btn indigo"
                title="Add Lesson Page Inside"
                onClick={() => s.openNode(node.id, "page")}
              >
                <Icon name="pagePlus" size={12} />
              </button>
            </>
          )}
          <button
            type="button"
            className="tree-act-btn"
            title="Rename"
            onClick={() => s.renameNode(node.id)}
          >
            <Icon name="rename" size={12} />
          </button>
          <button
            type="button"
            className="tree-act-btn rose"
            title="Delete"
            onClick={() => s.requestDeleteNode(node)}
          >
            <Icon name="trash" size={12} />
          </button>
        </div>
      </div>
      {isFolder && expanded && node.children.length > 0 && (
        <div>
          {node.children
            .filter((n) => matches(n, s.search.trim()))
            .map((n) => (
              <TreeNode key={n.id} node={n} depth={depth + 1} store={s} />
            ))}
        </div>
      )}
    </div>
  );
}
export default function TreeView() {
  const s = useWorkspace(),
    filtered = s.tree.filter((n) => matches(n, s.search.trim()));
  return (
    <div id="tree-container" className="tree-container">
      {filtered.length ? (
        filtered.map((n) => (
          <TreeNode key={n.id} node={n} depth={0} store={s} />
        ))
      ) : (
        <div
          style={{
            textAlign: "center",
            padding: "28px 12px",
            fontSize: "12px",
            color: "var(--text-muted)",
          }}
        >
          {s.loading ? "Loading…" : "No matching folders or pages found."}
        </div>
      )}
    </div>
  );
}
