import type {
  LocalMeta,
  SelfManageData,
  Notespace,
  WorkspaceIndex,
  WorkspaceNode,
} from "@/types/workspace";
import { allPages, findNode, FORMAT } from "./tree";
import { gitSHA } from "./images";

/** Ignore local-only navigation and folder expansion; compare real structure and page references. */
export async function fingerprint(
  spaces: Notespace[],
  selfManage?: SelfManageData,
) {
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
  const structure = spaces.map((n) => [
    n.id,
    n.name,
    !!n.isDefault,
    nodes(n.treeData),
  ]);
  // Preserve the old fingerprint for an empty dashboard (compatible migration).
  const routine = selfManage?.routine;
  const hasRoutine =
    !!routine &&
    (routine.versions.length > 0 ||
      Object.keys(routine.done).length > 0 ||
      Object.keys(routine.progressMs ?? {}).length > 0);
  const hasData =
    selfManage &&
    (selfManage.tasks.length ||
      selfManage.groups.length ||
      Object.keys(selfManage.dailyMs).length ||
      hasRoutine ||
      selfManage.problemTree ||
      selfManage.improvement !== undefined ||
      selfManage.lifeGoals !== undefined);
  return gitSHA(
    new TextEncoder().encode(
      JSON.stringify(
        hasData
          ? [
              structure,
              {
                version: 1,
                ...(selfManage.problemTree
                  ? {
                      problemTree: [
                        selfManage.problemTree.version,
                        selfManage.problemTree.algorithm,
                        selfManage.problemTree.iv,
                        selfManage.problemTree.ciphertext,
                      ],
                    }
                  : {}),
                ...(selfManage.improvement !== undefined
                  ? {
                      improvement: {
                        notes: selfManage.improvement.notes.map((n) => [
                          n.id,
                          n.title,
                          n.description,
                          n.category,
                          n.period.kind === "custom"
                            ? ["custom", n.period.start, n.period.end]
                            : n.period.kind === "month"
                              ? ["month", n.period.year, n.period.month]
                              : ["year", n.period.year],
                        ]),
                        quotes: selfManage.improvement.quotes.map((q) => [
                          q.id,
                          q.text,
                        ]),
                      },
                    }
                  : {}),
                ...(selfManage.lifeGoals !== undefined
                  ? {
                      lifeGoals: selfManage.lifeGoals.goals.map((g) => [
                        g.id,
                        g.title,
                        g.description,
                        g.horizon,
                        g.category,
                        g.target === null
                          ? null
                          : g.target.kind === "date"
                            ? ["date", g.target.date]
                            : g.target.kind === "month"
                              ? ["month", g.target.year, g.target.month]
                              : ["year", g.target.year],
                      ]),
                    }
                  : {}),
                groups: selfManage.groups.map((g) => [
                  g.id,
                  g.title,
                  g.deadline,
                ]),
                tasks: selfManage.tasks.map((t) => [
                  t.id,
                  t.title,
                  t.groupId,
                  t.deadline,
                ]),
                dailyMs: Object.entries(selfManage.dailyMs).sort(([a], [b]) =>
                  a.localeCompare(b),
                ),
                ...(hasRoutine && routine
                  ? {
                      routine: {
                        versions: [...routine.versions]
                          .sort(
                            (a, b) =>
                              a.id.localeCompare(b.id) ||
                              a.from.localeCompare(b.from),
                          )
                          .map((v) => [
                            v.id,
                            v.title,
                            v.kind,
                            [...v.days].sort(),
                            // Keep the old fixed-time fingerprint exactly the same.
                            ...(v.durationMinutes !== undefined
                              ? ["duration", v.durationMinutes]
                              : [v.start, v.end]),
                            v.category,
                            v.note,
                            v.from,
                            v.until,
                          ]),
                        done: Object.entries(routine.done)
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([day, ids]) => [day, [...ids].sort()]),
                        ...(Object.keys(routine.progressMs ?? {}).length
                          ? {
                              progressMs: Object.entries(
                                routine.progressMs ?? {},
                              )
                                .sort(([a], [b]) => a.localeCompare(b))
                                .map(([day, row]) => [
                                  day,
                                  Object.entries(row).sort(([a], [b]) =>
                                    a.localeCompare(b),
                                  ),
                                ]),
                            }
                          : {}),
                      },
                    }
                  : {}),
              },
            ]
          : structure,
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
    selfManage: remote.selfManage,
    notespaces,
    activeNotespaceId: notespaces.some((n) => n.id === activeId)
      ? activeId
      : remote.activeNotespaceId,
    baseRevision: remote.revision,
    baseGeneration: remote.generation ?? 0,
    baseFingerprint: await fingerprint(remote.notespaces, remote.selfManage),
  };
  return { meta, live, invalidate };
}
