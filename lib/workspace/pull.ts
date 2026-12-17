import type {
  LocalMeta,
  Notespace,
  WorkspaceIndex,
  WorkspaceNode,
} from "@/types/workspace";
import { allPages, findNode, FORMAT } from "./tree";
import { gitSHA } from "./images";

/** Ignore local-only navigation and folder expansion; compare real structure and page references. */
export async function fingerprint(spaces: Notespace[]) {
  function nodes(tree: WorkspaceNode[]): unknown[] {
    return tree.map((n) =>
      n.type === "folder"
        ? [n.id, n.type, n.title, nodes(n.children)]
        : [
            n.id,
            n.type,
            n.title,
            n.titleColor,
            n.subtitle,
            n.key,
            n.rev ?? null,
            [...(n.images ?? [])].sort(),
          ],
    );
  }
  return gitSHA(
    new TextEncoder().encode(
      JSON.stringify(
        spaces.map((n) => [n.id, n.name, !!n.isDefault, nodes(n.treeData)]),
      ),
    ),
  );
}

/** Keep the local open Notespace, page, and expanded folders where they still exist. */
export async function preparePull(
  remote: WorkspaceIndex,
  local: Notespace[],
  activeId: string,
) {
  const previous = new Map(allPages(local).map((p) => [p.key, p.rev]));
  const invalidate = new Set<string>();
  const notespaces = structuredClone(remote.notespaces);
  for (const ns of notespaces) {
    const old = local.find((n) => n.id === ns.id);
    if (!old) continue;
    const expanded = new Map<string, boolean>();
    function remember(tree: WorkspaceNode[]) {
      for (const n of tree)
        if (n.type === "folder") {
          expanded.set(n.id, n.expanded);
          remember(n.children);
        }
    }
    function restore(tree: WorkspaceNode[]) {
      for (const n of tree)
        if (n.type === "folder") {
          if (expanded.has(n.id)) n.expanded = expanded.get(n.id)!;
          restore(n.children);
        }
    }
    remember(old.treeData);
    restore(ns.treeData);
    ns.activeNodeId =
      old.activeNodeId && findNode(ns.treeData, old.activeNodeId)
        ? old.activeNodeId
        : null;
  }
  const live = new Set<string>();
  for (const p of allPages(notespaces)) {
    live.add(p.key);
    if (previous.get(p.key) !== p.rev) invalidate.add(p.key);
  }
  const meta: LocalMeta = {
    format: FORMAT,
    notespaces,
    activeNotespaceId: notespaces.some((n) => n.id === activeId)
      ? activeId
      : remote.activeNotespaceId,
    baseRevision: remote.revision,
    baseGeneration: remote.generation ?? 0,
    baseFingerprint: await fingerprint(remote.notespaces),
  };
  return { meta, live, invalidate };
}
