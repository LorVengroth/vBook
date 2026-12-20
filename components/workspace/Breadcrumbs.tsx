"use client";
import { Fragment } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { nodePath } from "@/lib/workspace/tree";
import { Icon } from "@/components/ui/Icon";
export default function Breadcrumbs() {
  const s = useWorkspace(),
    name = s.currentNs?.name || "Notespace",
    path = nodePath(s.tree, s.activeNodeId);
  if (s.view === "self-manage")
    return (
      <nav id="breadcrumbs" className="breadcrumbs">
        <span className="crumb-item current">
          <Icon name="check" size={14} color="#818cf8" /> Self Manage
        </span>
      </nav>
    );
  const sep = <Icon name="right" size={13} color="#475569" />;
  return (
    <nav id="breadcrumbs" className="breadcrumbs">
      <button
        type="button"
        className={
          "crumb-item" +
          (!path.length && s.view === "workspace" ? " current" : "")
        }
        title={"Back to " + name}
        onClick={() =>
          s.view === "github-sync" ? s.closeSync() : s.selectNode(null)
        }
      >
        <Icon name="grid" size={12} color="#818cf8" />
        <span>{name}</span>
      </button>
      {s.view === "github-sync" ? (
        <>
          {sep}
          <span className="crumb-item current" style={{ color: "#6ee7b7" }}>
            <Icon name="github" size={12} />
            <span>Sync &amp; Replace JSON on GitHub</span>
          </span>
        </>
      ) : (
        path.map((n, i) => (
          <Fragment key={n.id}>
            {sep}
            <button
              type="button"
              className={
                "crumb-item" + (i === path.length - 1 ? " current" : "")
              }
              onClick={() => s.selectNode(n.id)}
            >
              <Icon
                name={n.type === "folder" ? "folder" : "page"}
                size={12}
                color={n.type === "folder" ? "#fbbf24" : "#38bdf8"}
              />
              <span>{n.title}</span>
            </button>
          </Fragment>
        ))
      )}
    </nav>
  );
}
