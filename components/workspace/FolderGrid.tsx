"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { WorkspaceNode } from "@/types/workspace";
import { Icon } from "@/components/ui/Icon";

export default function FolderGrid({ items }: { items: WorkspaceNode[] }) {
  const s = useWorkspace();
  const sections = [
    { title: "Folders", items: items.filter((item) => item.type === "folder") },
    { title: "Pages", items: items.filter((item) => item.type === "page") },
  ];

  return (
    <div className="overview-sections">
      {sections
        .filter((section) => section.items.length > 0)
        .map((section) => (
          <section
            className="overview-section"
            key={section.title}
            aria-label={section.title}
          >
            <h2 className="overview-section-heading">
              {section.title}
              <span>{section.items.length}</span>
            </h2>
            <div className="folder-grid">
              {section.items.map((item) => {
                const folder = item.type === "folder";
                const count = folder
                  ? item.children.length
                  : (item.blocks?.length ?? item.blockCount ?? 0);
                const detail = folder
                  ? count + " item" + (count === 1 ? "" : "s")
                  : item.subtitle ||
                    count + " block" + (count === 1 ? "" : "s");
                return (
                  <button
                    type="button"
                    className="folder-card"
                    key={item.id}
                    title={item.title + " — " + detail}
                    disabled={!s.canEdit}
                    onClick={() => s.selectNode(item.id)}
                  >
                    <span
                      className={
                        "overview-card-icon" +
                        (folder ? " is-folder" : " is-page")
                      }
                    >
                      <Icon
                        name={folder ? "folder" : "page"}
                        size={19}
                        stroke={2.2}
                      />
                    </span>
                    <span className="overview-card-text">
                      <span className="overview-card-title">{item.title}</span>
                      <span className="overview-card-detail">{detail}</span>
                    </span>
                    <Icon
                      name="right"
                      className="overview-card-arrow"
                      size={14}
                      stroke={2.3}
                    />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
    </div>
  );
}
