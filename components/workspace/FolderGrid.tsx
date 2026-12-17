"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { WorkspaceNode } from "@/types/workspace";
import { Icon } from "@/components/ui/Icon";
export default function FolderGrid({ items }: { items: WorkspaceNode[] }) {
  const s = useWorkspace();
  return (
    <div className="folder-grid">
      {items.map((item) => {
        const f = item.type === "folder",
          count = f
            ? item.children.length
            : (item.blocks?.length ?? item.blockCount ?? 0);
        return (
          <div
            className="folder-card"
            key={item.id}
            onClick={() => s.selectNode(item.id)}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  background: f
                    ? "rgba(245,158,11,0.12)"
                    : "rgba(14,165,233,0.12)",
                  border:
                    "1px solid " +
                    (f ? "rgba(245,158,11,0.25)" : "rgba(56,189,248,0.25)"),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon
                  name={f ? "folder" : "page"}
                  size={16}
                  color={f ? "#fbbf24" : "#38bdf8"}
                />
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "13.5px",
                    fontWeight: 600,
                    color: "#f1f5f9",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.title}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: "#64748b",
                    marginTop: 3,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {f
                    ? "Folder · " + count + " item" + (count === 1 ? "" : "s")
                    : item.subtitle ||
                      "Lesson Page · " +
                        count +
                        " block" +
                        (count === 1 ? "" : "s")}
                </div>
              </div>
            </div>
            <Icon
              name="right"
              size={15}
              color="#475569"
              stroke={2.3}
              style={{ marginTop: 4 }}
            />
          </div>
        );
      })}
    </div>
  );
}
