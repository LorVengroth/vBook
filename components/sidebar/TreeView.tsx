"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { WorkspaceController } from "@/lib/workspace/controller";
import { matches } from "@/lib/workspace/tree";
import type { WorkspaceNode } from "@/types/workspace";
import { Icon } from "@/components/ui/Icon";
import { useTreeDrag } from "@/hooks/useTreeDrag";
type DragState = ReturnType<typeof useTreeDrag>;
function TreeNode({
  node,
  depth,
  store: s,
  drag,
  enabled,
}: {
  node: WorkspaceNode;
  depth: number;
  store: WorkspaceController;
  drag: DragState;
  enabled: boolean;
}) {
  const isFolder = node.type === "folder",
    expanded =
      !!s.search ||
      (isFolder && (node.expanded || drag.hoverExpanded.has(node.id))),
    active = s.view === "workspace" && node.id === s.activeNodeId,
    destination = drag.target?.parentId === node.id ? drag.target : null;
  return (
    <div>
      <div
        className={
          "tree-row" +
          (active ? (isFolder ? " active-folder" : " active-page") : "") +
          (drag.source === node.id ? " tree-drag-source" : "") +
          (destination
            ? destination.error
              ? " tree-drop-invalid"
              : " tree-drop-target"
            : "")
        }
        style={{ paddingLeft: depth * 14 + 8 }}
        data-tree-node-id={node.id}
        data-tree-kind={node.type}
        title={destination?.error || node.title}
      >
        <div
          className="tree-row-left"
          draggable={enabled}
          data-tree-drag-id={node.id}
          onClick={() => s.selectNode(node.id)}
        >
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
              <TreeNode
                key={n.id}
                node={n}
                depth={depth + 1}
                store={s}
                drag={drag}
                enabled={enabled}
              />
            ))}
        </div>
      )}
    </div>
  );
}
export default function TreeView() {
  const s = useWorkspace(),
    filtered = s.tree.filter((n) => matches(n, s.search.trim()));
  const enabled = s.canEdit && !s.dialog && !s.search.trim() && !s.rail;
  const drag = useTreeDrag(s, enabled, s.activeNotespaceId);
  const rootTarget = drag.target?.parentId === null ? drag.target : null;
  return (
    <div id="tree-container" ref={drag.root} className="tree-container">
      {filtered.length ? (
        filtered.map((n) => (
          <TreeNode
            key={n.id}
            node={n}
            depth={0}
            store={s}
            drag={drag}
            enabled={enabled}
          />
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
      {drag.source && (
        <div
          data-tree-root-drop
          className={
            "tree-root-drop" +
            (rootTarget
              ? rootTarget.error
                ? " tree-drop-invalid"
                : " tree-drop-target"
              : "")
          }
          title={rootTarget?.error || "Move to Notespace root"}
        >
          <Icon name="folder" size={13} />
          Drop here to move to root
        </div>
      )}
    </div>
  );
}
