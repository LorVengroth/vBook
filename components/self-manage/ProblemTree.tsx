"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import StyledDropdown from "@/components/ui/StyledDropdown";
import ProblemTreeCanvas, {
  type TreeCanvasHandle,
  type TreeCanvasMemory,
} from "./ProblemTreeCanvas";
import type { ProblemTreeEnvelope } from "@/types/workspace";
import {
  PRIORITIES,
  PROBLEM_STATUSES,
  MAX_NODES,
  type ProblemTreeData,
  type ProblemTreeNode,
  type ProblemNode,
  type Priority,
  type ProblemStatus,
  branchIds,
  categoryOf,
  decryptProblemTree,
  emptyProblemTree,
  encryptProblemTree,
  labelFor,
  pathTo,
  unlockProblemTree,
  validTree,
} from "@/lib/workspace/problem-tree";

const priorityOptions = PRIORITIES.map((p) => [p, labelFor(p)] as const);
const statusOptions = PROBLEM_STATUSES.map((p) => [p, labelFor(p)] as const);
type Unlocked = {
  key: CryptoKey;
  envelope: ProblemTreeEnvelope | undefined;
  tree: ProblemTreeData;
};
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Problem Tree operation failed.";

function Dot({ tone }: { tone: string }) {
  return <i className={"pt-dot " + tone} aria-hidden="true" />;
}
function Pill({ tone }: { tone: string }) {
  return (
    <span className={"pt-pill " + tone}>
      <Dot tone={tone} />
      {labelFor(tone)}
    </span>
  );
}

/** No plaintext or key ever enters WorkspaceController, storage or localStorage. */
export default function ProblemTree({ onBack }: { onBack: () => void }) {
  const s = useWorkspace();
  const envelope = s.selfManage.problemTree;
  const [session, setSession] = useState<Unlocked | null>(null);
  const live = useRef<Unlocked | null>(null);
  const seq = useRef(0);
  const running = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const setUnlocked = (next: Unlocked | null) => {
    live.current = next;
    setSession(next);
  };
  function lock() {
    seq.current++;
    request.current?.abort();
    request.current = null;
    running.current = false;
    setUnlocked(null);
    setPassword("");
    setShow(false);
    setError("");
    setBusy(false);
  }
  useEffect(
    () => () => {
      // Tab switch, Back to Notes, GitHub Sync, page navigation, component disposal.
      seq.current++;
      request.current?.abort();
      request.current = null;
      live.current = null;
      running.current = false;
    },
    [],
  );
  useEffect(() => {
    // Automatic pull or recovery replacement: never display outdated decrypted data.
    if (live.current && live.current.envelope !== envelope) lock();
  }, [envelope]);
  useEffect(() => {
    // Also drop the in-memory session when the browser leaves the page.
    // pagehide helps prevent an unlocked page being restored by back/forward cache.
    const hide = () => lock();
    window.addEventListener("pagehide", hide);
    return () => window.removeEventListener("pagehide", hide);
  }, []);
  async function unlock(e: FormEvent) {
    e.preventDefault();
    if (running.current || !password || !s.canEdit) return;
    const token = ++seq.current;
    const expected = envelope;
    const entered = password;
    const controller = new AbortController();
    request.current = controller;
    setPassword("");
    setShow(false);
    setError("");
    running.current = true;
    setBusy(true);
    try {
      const key = await unlockProblemTree(entered, controller.signal);
      const tree = expected
        ? await decryptProblemTree(expected, key)
        : emptyProblemTree();
      if (seq.current !== token) return;
      if (s.selfManage.problemTree !== expected || !s.canEdit)
        throw Error("Workspace changed. Unlock again.");
      setUnlocked({ key, envelope: expected, tree });
    } catch (e) {
      if (seq.current === token) setError(message(e));
    } finally {
      if (seq.current === token) {
        running.current = false;
        request.current = null;
        setBusy(false);
      }
    }
  }
  async function save(next: ProblemTreeData): Promise<boolean> {
    const current = live.current;
    if (
      !current ||
      running.current ||
      !s.canEdit ||
      current.envelope !== s.selfManage.problemTree
    )
      return false;
    const token = ++seq.current;
    running.current = true;
    setBusy(true);
    setError("");
    let committed = false;
    try {
      // Once Save was clicked, finish the encrypted write even if navigation
      // unmounts the editor. Never commit stale data over a newer vault.
      const encrypted = await encryptProblemTree(next, current.key);
      const replacement = { key: current.key, tree: next, envelope: encrypted };
      if (seq.current === token) live.current = replacement;
      if (!s.saveProblemTreeEnvelope(encrypted, current.envelope)) {
        if (seq.current === token) live.current = current;
        throw Error(
          "Workspace changed before save. Reopen Problem Tree and try again.",
        );
      }
      committed = true;
      if (seq.current === token) setUnlocked(replacement);
      await s.storage.flush();
      return true;
    } catch (e) {
      const reason = committed
        ? "Encrypted change is in memory, but local saving failed. Do not reload. Export Self Manage JSON or retry local saving."
        : message(e);
      if (seq.current === token) setError(reason);
      else s.showToast(reason, "error");
      // The controller accepted the change, so the editor must not create a
      // second duplicate node if the disk write failed. The global save status
      // and explicit error continue to indicate the pending failure.
      return committed;
    } finally {
      if (seq.current === token) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  if (!session || session.envelope !== envelope) {
    return (
      <section className="sm-card pt-lock-stage">
        <form className="pt-lock-card" onSubmit={unlock}>
          <div className="pt-lock-symbol">
            <Icon name="lock" size={34} />
          </div>
          <h2>Problem Tree is locked</h2>
          <p>Enter your Sync to GitHub password to unlock.</p>
          <label className="pt-password-label" htmlFor="pt-password">
            Password
          </label>
          <div className="pt-password-field">
            <Icon name="lock" size={19} />
            <input
              id="pt-password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              maxLength={1024}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              disabled={busy || !s.canEdit}
              required
            />
            <button
              type="button"
              className="pt-icon-btn"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow((v) => !v)}
              disabled={busy}
            >
              <Icon name={show ? "eyeOff" : "eye"} size={20} />
            </button>
          </div>
          {error && (
            <p className="pt-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="sm-btn primary pt-unlock"
            disabled={!password || busy || !s.canEdit}
          >
            <Icon name="lock" size={18} />
            {busy ? "Unlocking…" : "Unlock Problem Tree"}
          </button>
          <button
            type="button"
            className="pt-back"
            onClick={() => {
              lock();
              onBack();
            }}
          >
            Back to Overview
          </button>
        </form>
      </section>
    );
  }
  return (
    <ProblemTreeEditor
      tree={session.tree}
      save={save}
      lock={lock}
      disabled={busy || !s.canEdit}
      saving={busy}
      error={error}
      retrySave={async () => {
        try {
          await s.storage.flush();
          setError("");
        } catch {
          setError(
            "Local storage still failed. Export Self Manage JSON before reloading.",
          );
        }
      }}
    />
  );
}

type Draft = {
  id?: string;
  parentId: string | null;
  title: string;
  priority: Priority;
  status: ProblemStatus;
  notes: string;
  solution: string;
};
type View = "tree" | "priority";

function newDraft(parentId: string | null): Draft {
  return {
    parentId,
    title: "",
    priority: "medium",
    status: "open",
    notes: "",
    solution: "",
  };
}
function ancestors(node: ProblemTreeNode, byId: Map<string, ProblemTreeNode>) {
  const path = [node];
  while (path[0].parentId) {
    const parent = byId.get(path[0].parentId);
    if (!parent) break;
    path.unshift(parent);
  }
  return path;
}

/** UI creation limit only. Existing encrypted trees may contain older,
 * deeper problems; do not change the storage validator or remove their data. */
export const MAX_NEW_PROBLEM_LEVEL = 2;
export function problemLevel(
  id: string,
  byId: ReadonlyMap<string, ProblemTreeNode>,
): number {
  let current = byId.get(id);
  let level = 0;
  const seen = new Set<string>();
  while (current?.kind === "problem") {
    if (seen.has(current.id)) return Infinity;
    seen.add(current.id);
    level++;
    current = byId.get(current.parentId);
  }
  return current?.kind === "category" ? level : Infinity;
}
export function canAddUnder(
  parentId: string | null,
  byId: ReadonlyMap<string, ProblemTreeNode>,
) {
  return (
    parentId === null || problemLevel(parentId, byId) < MAX_NEW_PROBLEM_LEVEL
  );
}

/** A real read-only document, not the edit form in a disabled state.
 * Text stays plain React text: no HTML injection, no URL or storage for it. */
export function ProblemReadPage({
  node,
  categoryTitle,
  subProblems,
  terminal = false,
  onOpen,
}: {
  node: ProblemTreeNode;
  categoryTitle: string;
  subProblems: ProblemTreeNode[];
  terminal?: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <article
      className={
        "pt-read-page " +
        (node.kind === "category" ? "pt-category-reader" : "pt-problem-reader")
      }
      aria-label="Problem read mode"
    >
      <header className="pt-read-header">
        <h2 className="pt-read-title" tabIndex={-1} data-pt-reader-heading>
          {node.kind === "problem" ? (
            <Dot tone={node.priority} />
          ) : (
            <Icon name="folder" size={31} />
          )}
          <span>{node.title}</span>
        </h2>
        {node.kind === "problem" && (
          <div className="pt-read-meta">
            <span className="pt-category-chip">
              <Icon name="folder" size={16} />
              {categoryTitle}
            </span>
            <span className={"pt-pill " + node.priority}>
              <Dot tone={node.priority} />
              {labelFor(node.priority)} priority
            </span>
            <Pill tone={node.status} />
          </div>
        )}
      </header>
      {(!terminal || subProblems.length > 0) && (
        <section
          className="pt-read-section pt-read-children"
          aria-labelledby="pt-sub-heading"
        >
          <div className="pt-read-section-head">
            <h3 id="pt-sub-heading">
              <Icon name="folderPlus" size={23} />
              {node.kind === "category"
                ? "Problems"
                : terminal
                  ? "Existing sub-problems"
                  : "Sub-problems"}
            </h3>
            <span className="pt-read-child-count">{subProblems.length}</span>
          </div>
          {terminal && subProblems.length > 0 && (
            <p className="pt-legacy-note">
              These deeper problems were created before the two-level limit.
              Open them here; no new deeper problems can be added.
            </p>
          )}
          {subProblems.length ? (
            <div className="pt-reader-child-list">
              {subProblems.map((child) => (
                <button
                  type="button"
                  className="pt-reader-child"
                  key={child.id}
                  onClick={() => onOpen(child.id)}
                >
                  {child.kind === "problem" ? (
                    <Dot tone={child.priority} />
                  ) : (
                    <Icon name="folder" size={17} />
                  )}
                  <span className="pt-reader-child-title">{child.title}</span>
                  {child.kind === "problem" && (
                    <span className="pt-reader-child-badges">
                      <Pill tone={child.priority} />
                      <Pill tone={child.status} />
                    </span>
                  )}
                  <span className="pt-reader-child-arrow">
                    <Icon name="right" size={19} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="pt-readable pt-placeholder">
              {node.kind === "category"
                ? "No problems yet."
                : "No sub-problems yet."}
            </p>
          )}
        </section>
      )}
      {node.kind === "problem" && (
        <div className="pt-read-columns">
          <section
            className="pt-read-section"
            aria-labelledby="pt-notes-heading"
          >
            <h3 id="pt-notes-heading">
              <Icon name="lesson" size={23} /> Notes
            </h3>
            {node.notes.trim() ? (
              <div className="pt-readable">{node.notes}</div>
            ) : (
              <p className="pt-readable pt-placeholder">No notes yet.</p>
            )}
          </section>
          <section
            className="pt-read-section pt-solution-section"
            aria-labelledby="pt-solution-heading"
          >
            <h3 id="pt-solution-heading">
              <Icon name="check" size={23} /> Possible solution
            </h3>
            {node.solution.trim() ? (
              <div className="pt-readable">{node.solution}</div>
            ) : (
              <p className="pt-readable pt-placeholder">No solution yet.</p>
            )}
          </section>
        </div>
      )}
    </article>
  );
}

export function ProblemTreeEditor({
  tree,
  save,
  lock,
  disabled,
  saving,
  error,
  retrySave,
}: {
  tree: ProblemTreeData;
  save: (next: ProblemTreeData) => Promise<boolean>;
  lock: () => void;
  disabled: boolean;
  saving: boolean;
  error: string;
  retrySave: () => Promise<void>;
}) {
  const [view, setView] = useState<View>("tree");
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("unresolved");
  const [closed, setClosed] = useState<string[]>([]);
  const [full, setFull] = useState(false);
  const [nativeFull, setNativeFull] = useState(false);
  const [more, setMore] = useState(false);
  const canvas = useRef<TreeCanvasHandle>(null);
  const workspace = useRef<HTMLElement>(null);
  const moreArea = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const canvasMemory = useRef<TreeCanvasMemory>({
    zoom: 0.9,
    left: 0,
    top: 0,
    ready: false,
  });
  const byId = useMemo(
    () => new Map(tree.nodes.map((n) => [n.id, n])),
    [tree.nodes],
  );
  const children = useMemo(() => {
    const map = new Map<string, ProblemTreeNode[]>();
    for (const n of tree.nodes)
      if (n.parentId) {
        const list = map.get(n.parentId) || [];
        list.push(n);
        map.set(n.parentId, list);
      }
    return map;
  }, [tree.nodes]);
  const categories = tree.nodes.filter((n) => n.kind === "category");
  const selectedNode = selected ? byId.get(selected) : undefined;
  const deleteNode = deleting ? byId.get(deleting) : undefined;
  const deleteCount = deleteNode ? branchIds(tree, deleteNode.id).size : 0;
  const canCreate =
    tree.nodes.length < MAX_NODES && !disabled && !draft && !deleting;
  const screen = draft
    ? "edit"
    : deleteNode
      ? "delete"
      : selectedNode
        ? "read"
        : "overview";
  const filtered = tree.nodes.filter(
    (n): n is ProblemNode =>
      n.kind === "problem" &&
      (category === "all" || categoryOf(n, byId) === category) &&
      (status === "all" ||
        (status === "unresolved"
          ? n.status !== "resolved"
          : n.status === status)),
  );

  useEffect(() => {
    if (selected && !byId.has(selected)) setSelected(null);
    if (category !== "all" && !byId.has(category)) setCategory("all");
  }, [byId, selected, category]);

  useEffect(() => {
    if (screen === "read") {
      workspace.current
        ?.querySelector<HTMLElement>("[data-pt-reader-heading]")
        ?.focus();
    } else if (screen === "delete") {
      workspace.current
        ?.querySelector<HTMLElement>("[data-pt-cancel-delete]")
        ?.focus();
    }
  }, [screen, selected, view]);

  useEffect(() => {
    if (!more) return;
    const outside = (event: PointerEvent) => {
      if (!moreArea.current?.contains(event.target as Node)) setMore(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMore(false);
        moreButton.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [more]);

  function exitFull() {
    setFull(false);
    if (document.fullscreenElement === workspace.current)
      void document.exitFullscreen().catch(() => {});
  }
  async function toggleFull() {
    if (full || nativeFull) {
      exitFull();
      return;
    }
    const element = workspace.current;
    if (!element) return;
    try {
      if (!element.requestFullscreen) throw Error("Fullscreen unavailable");
      await element.requestFullscreen();
    } catch {
      // Browser fallback: expanded view stays inside the app.
      setFull(true);
    }
  }
  useEffect(() => {
    const change = () =>
      setNativeFull(document.fullscreenElement === workspace.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    if (screen !== "overview" || view !== "tree") exitFull();
  }, [screen, view]);
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [full]);

  function choose(id: string) {
    if (draft || deleting || !byId.has(id)) return;
    setSelected(id);
    setMore(false);
    setLocalError("");
  }
  function backToOverview() {
    if (saving) return;
    setSelected(null);
    setDraft(null);
    setDeleting(null);
    setMore(false);
    setLocalError("");
  }
  function startNew(parentId: string | null) {
    if (!canCreate || (parentId !== null && !byId.has(parentId))) return;
    if (!canAddUnder(parentId, byId)) {
      setLocalError("Only main problems can have sub-problems.");
      return;
    }
    setMore(false);
    setLocalError("");
    setDraft(newDraft(parentId));
    if (parentId) setClosed((v) => v.filter((id) => id !== parentId));
  }
  function edit(node: ProblemTreeNode) {
    if (disabled || draft || deleting) return;
    setMore(false);
    setLocalError("");
    setDraft(
      node.kind === "category"
        ? { ...newDraft(null), id: node.id, title: node.title }
        : {
            id: node.id,
            parentId: node.parentId,
            title: node.title,
            priority: node.priority,
            status: node.status,
            notes: node.notes,
            solution: node.solution,
          },
    );
  }
  function cancelDraft() {
    if (saving) return;
    setDraft(null);
    setLocalError("");
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft || disabled || !draft.title.trim()) return;
    // Creating only: edits of older deeper nodes remain valid and encrypted.
    if (!draft.id && !canAddUnder(draft.parentId, byId)) {
      setLocalError("Only main problems can have sub-problems.");
      return;
    }
    const id = draft.id || crypto.randomUUID();
    const title = draft.title.trim();
    if (
      tree.nodes.some(
        (n) =>
          n.id !== id &&
          n.parentId === draft.parentId &&
          n.title.trim().toLowerCase().normalize("NFC") ===
            title.toLowerCase().normalize("NFC"),
      )
    ) {
      setLocalError("A node with this name already exists at this level.");
      return;
    }
    const node: ProblemTreeNode =
      draft.parentId === null
        ? { id, parentId: null, kind: "category", title }
        : {
            id,
            parentId: draft.parentId,
            kind: "problem",
            title,
            priority: draft.priority,
            status: draft.status,
            notes: draft.notes,
            solution: draft.solution,
          };
    const next: ProblemTreeData = {
      version: 1,
      nodes: draft.id
        ? tree.nodes.map((n) => (n.id === id ? node : n))
        : [...tree.nodes, node],
    };
    if (!validTree(next)) {
      setLocalError("Invalid tree or hierarchy limit reached.");
      return;
    }
    setLocalError("");
    // All writes still cross the original encrypted save boundary.
    if (await save(next)) {
      setSelected(id);
      setDraft(null);
    }
  }
  async function removeBranch() {
    if (!deleteNode || disabled) return;
    const ids = branchIds(tree, deleteNode.id);
    const parent = deleteNode.parentId;
    if (
      await save({
        version: 1,
        nodes: tree.nodes.filter((n) => !ids.has(n.id)),
      })
    ) {
      setDeleting(null);
      setSelected(parent);
      setMore(false);
    }
  }
  function toggle(id: string) {
    setClosed((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  }

  function nodeCard(n: ProblemTreeNode) {
    const level = problemLevel(n.id, byId);
    const terminal = level >= MAX_NEW_PROBLEM_LEVEL;
    const childCount = children.get(n.id)?.length || 0;
    const hasVisibleChildren = !terminal && childCount > 0;
    const depthClass =
      n.kind === "category"
        ? "pt-level-category pt-category"
        : terminal
          ? "pt-level-sub pt-problem-node"
          : "pt-level-main pt-problem-node";
    const title =
      n.kind === "problem"
        ? n.title +
          " — " +
          labelFor(n.priority) +
          " priority · " +
          labelFor(n.status)
        : n.title;
    return (
      <div className={"pt-node " + depthClass} data-pt-level={level}>
        {!terminal &&
          (hasVisibleChildren ? (
            <button
              type="button"
              title={closed.includes(n.id) ? "Expand" : "Collapse"}
              aria-label={
                (closed.includes(n.id) ? "Expand " : "Collapse ") + n.title
              }
              aria-expanded={!closed.includes(n.id)}
              className="pt-icon-btn pt-branch-toggle"
              onClick={() => toggle(n.id)}
            >
              <Icon name={closed.includes(n.id) ? "right" : "down"} size={14} />
            </button>
          ) : (
            <span className="pt-branch-spacer" aria-hidden="true" />
          ))}
        <button
          type="button"
          className="pt-node-title"
          onClick={() => choose(n.id)}
          aria-label={"Open " + n.title}
          title={title}
        >
          {n.kind === "category" ? (
            <Icon name="folder" size={17} />
          ) : (
            <Dot tone={n.priority} />
          )}
          <span className="pt-node-copy">{n.title}</span>
          {n.kind === "problem" && n.status === "resolved" && (
            <span className="pt-node-resolved" title="Resolved">
              <Icon name="check" size={13} />
            </span>
          )}
          {n.kind === "problem" && !terminal && <Pill tone={n.priority} />}
          {childCount > 0 && (terminal || closed.includes(n.id)) && (
            <span
              className="pt-branch-count"
              title={
                terminal
                  ? "Existing deeper problems — open to read"
                  : "Direct problems"
              }
            >
              {childCount}
            </span>
          )}
          {terminal && (
            <span className="pt-node-open" aria-hidden="true">
              <Icon name="right" size={15} />
            </span>
          )}
        </button>
        {!terminal && (
          <>
            <button
              type="button"
              className="pt-icon-btn"
              disabled={!canCreate}
              aria-label={
                (n.kind === "category"
                  ? "Add problem to "
                  : "Add sub-problem to ") + n.title
              }
              title={n.kind === "category" ? "Add problem" : "Add sub-problem"}
              onClick={() => startNew(n.id)}
            >
              <Icon name="plus" size={14} />
            </button>
            <button
              type="button"
              className="pt-icon-btn"
              disabled={disabled}
              aria-label={"Edit " + n.title}
              title="Edit"
              onClick={() => edit(n)}
            >
              <Icon name="rename" size={14} />
            </button>
          </>
        )}
      </div>
    );
  }
  function branches(id: string) {
    // Tree diagram stops at level 2, even for legacy data; the reader still
    // exposes its actual children and priority view still lists all problems.
    if (problemLevel(id, byId) >= MAX_NEW_PROBLEM_LEVEL) return null;
    const items = children.get(id) || [];
    if (!items.length || closed.includes(id)) return null;
    return (
      <ul className="pt-branches">
        {items.map((n) => (
          <li key={n.id}>
            {nodeCard(n)}
            {branches(n.id)}
          </li>
        ))}
      </ul>
    );
  }

  function breadcrumbs(node: ProblemTreeNode) {
    const trail = ancestors(node, byId);
    return (
      <nav className="pt-breadcrumb" aria-label="Problem path">
        <button type="button" onClick={backToOverview}>
          <Icon name="folder" size={16} /> Problem Tree
        </button>
        {trail.map((item, i) => (
          <span className="pt-bread-part" key={item.id}>
            <Icon name="right" size={13} />
            {i === trail.length - 1 ? (
              <strong aria-current="page">{item.title}</strong>
            ) : (
              <button type="button" onClick={() => choose(item.id)}>
                {item.title}
              </button>
            )}
          </span>
        ))}
      </nav>
    );
  }

  function alerts() {
    return (
      <>
        {error && (
          <div className="pt-error" role="alert">
            {error}
            {error.includes("local saving failed") ||
            error.includes("Local storage still failed") ? (
              <button
                type="button"
                className="sm-btn pt-retry"
                onClick={() => void retrySave()}
                disabled={disabled}
              >
                Retry local saving
              </button>
            ) : null}
          </div>
        )}
        {localError && (
          <p className="pt-error" role="alert">
            {localError}
          </p>
        )}
        {saving && (
          <p className="pt-saving" role="status">
            Encrypting and saving…
          </p>
        )}
      </>
    );
  }

  const backLabel = view === "tree" ? "Back to Tree" : "Back to Priority";
  return (
    <section
      className={
        "sm-card pt-workspace pt-layout-v2 pt-layout-v3 pt-compact-v4" +
        (full ? " pt-expanded" : "") +
        (screen === "read" && selectedNode?.kind === "category"
          ? " pt-category-screen"
          : "")
      }
      ref={workspace}
    >
      {screen === "overview" ? (
        <header className="pt-toolbar">
          <h2>
            <span className="pt-heading-icon" aria-hidden="true">
              <Icon name="folder" size={22} />
            </span>{" "}
            Problem Tree
          </h2>
          <div
            className="pt-segment"
            role="group"
            aria-label="Problem Tree view"
          >
            <button
              type="button"
              className={view === "tree" ? "active" : ""}
              aria-pressed={view === "tree"}
              onClick={() => setView("tree")}
            >
              Tree View
            </button>
            <button
              type="button"
              className={view === "priority" ? "active" : ""}
              aria-pressed={view === "priority"}
              onClick={() => setView("priority")}
            >
              Priority View
            </button>
          </div>
          <div className="pt-toolbar-tools">
            {view === "tree" ? (
              <>
                <button
                  type="button"
                  className="sm-btn"
                  onClick={() => setClosed([...children.keys()])}
                >
                  Collapse all
                </button>
                <button
                  type="button"
                  className="sm-btn"
                  onClick={() => setClosed([])}
                >
                  Expand all
                </button>
                <button
                  type="button"
                  className="sm-btn"
                  onClick={() => canvas.current?.fit()}
                >
                  Fit view
                </button>
                <button
                  type="button"
                  className="sm-btn pt-fullscreen-toggle"
                  aria-label={
                    full || nativeFull ? "Exit fullscreen" : "Fullscreen"
                  }
                  title={full || nativeFull ? "Exit fullscreen" : "Fullscreen"}
                  onClick={() => void toggleFull()}
                >
                  {full || nativeFull ? "×" : "⛶"}
                </button>
              </>
            ) : (
              <>
                <StyledDropdown
                  className="pt-dropdown pt-filter"
                  menuClassName="pt-modern-menu"
                  value={category}
                  label="Filter category"
                  options={[
                    ["all", "All categories"],
                    ...categories.map((n) => [n.id, n.title] as const),
                  ]}
                  onChange={setCategory}
                  leadingIcon={<Icon name="folder" size={16} />}
                />
                <StyledDropdown
                  className="pt-dropdown pt-filter"
                  menuClassName="pt-modern-menu"
                  value={status}
                  label="Filter status"
                  options={[
                    ["unresolved", "Unresolved"],
                    ["all", "All statuses"],
                    ...statusOptions,
                  ]}
                  onChange={setStatus}
                />
              </>
            )}
            <button
              type="button"
              className="sm-btn"
              onClick={lock}
              title="Lock Problem Tree"
            >
              <Icon name="lock" size={17} /> Lock
            </button>
            <button
              type="button"
              className="sm-btn primary"
              disabled={!canCreate}
              onClick={() => startNew(null)}
            >
              <Icon name="plus" size={17} /> Category
            </button>
          </div>
        </header>
      ) : screen === "read" && selectedNode ? (
        <header className="pt-reader-toolbar">
          <button type="button" className="sm-btn" onClick={backToOverview}>
            <Icon name="left" size={17} />
            {backLabel}
          </button>
          {breadcrumbs(selectedNode)}
          <div className="pt-reader-actions">
            {canAddUnder(selectedNode.id, byId) && (
              <button
                type="button"
                className="sm-btn primary"
                onClick={() => startNew(selectedNode.id)}
                disabled={!canCreate}
              >
                <Icon name="plus" size={17} />{" "}
                {selectedNode.kind === "category"
                  ? "Add problem"
                  : "Add sub-problem"}
              </button>
            )}
            <button
              type="button"
              className="sm-btn"
              onClick={() => edit(selectedNode)}
              disabled={disabled}
            >
              <Icon name="rename" size={17} /> Edit{" "}
              {selectedNode.kind === "category" ? "category" : "problem"}
            </button>
            <button
              type="button"
              className="sm-btn"
              onClick={lock}
              title="Lock Problem Tree"
            >
              <Icon name="lock" size={17} /> Lock
            </button>
            <div className="pt-more" ref={moreArea}>
              <button
                type="button"
                className="sm-btn pt-more-trigger"
                aria-label="More actions"
                aria-expanded={more}
                aria-controls={more ? "pt-more-actions" : undefined}
                onClick={() => setMore((v) => !v)}
                ref={moreButton}
                disabled={disabled}
              >
                <span aria-hidden="true">•••</span>
              </button>
              {more && (
                <div className="pt-more-menu" id="pt-more-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setMore(false);
                      setDeleting(selectedNode.id);
                    }}
                    disabled={disabled}
                  >
                    <Icon name="trash" size={17} /> Delete{" "}
                    {selectedNode.kind === "category" ? "category" : "problem"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      ) : (
        <header className="pt-reader-toolbar">
          <button
            type="button"
            className="sm-btn"
            onClick={screen === "edit" ? cancelDraft : () => setDeleting(null)}
            disabled={saving}
          >
            <Icon name="left" size={17} /> Cancel
          </button>
          <h2 className="pt-edit-toolbar-title">
            {draft
              ? (draft.id ? "Edit " : "New ") +
                (draft.parentId === null ? "category" : "problem")
              : "Confirm deletion"}
          </h2>
          <div className="pt-reader-actions">
            <button type="button" className="sm-btn" onClick={lock}>
              <Icon name="lock" size={17} /> Lock
            </button>
          </div>
        </header>
      )}
      {alerts()}

      {screen === "overview" ? (
        <div className="pt-body pt-full-width">
          {view === "tree" ? (
            <ProblemTreeCanvas ref={canvas} memory={canvasMemory.current}>
              <div className="pt-root">
                <Icon name="brand" size={20} /> My problems
              </div>
              {!categories.length ? (
                <div className="pt-empty">
                  <p>No categories yet.</p>
                  <button
                    type="button"
                    className="sm-btn primary"
                    disabled={!canCreate}
                    onClick={() => startNew(null)}
                  >
                    + Add first category
                  </button>
                </div>
              ) : (
                <div className="pt-categories">
                  {categories.map((n) => (
                    <div className="pt-category-branch" key={n.id}>
                      {nodeCard(n)}
                      {branches(n.id)}
                    </div>
                  ))}
                </div>
              )}
            </ProblemTreeCanvas>
          ) : (
            <div
              className="pt-priority-board"
              aria-label="Problems ordered by priority"
            >
              {PRIORITIES.map((priority) => {
                const items = filtered.filter((n) => n.priority === priority);
                return (
                  <section
                    key={priority}
                    className={"pt-priority-lane pt-priority-group " + priority}
                  >
                    <h3 className="pt-priority-heading">
                      <Dot tone={priority} />{" "}
                      <strong>{labelFor(priority)}</strong>
                      <span className="pt-count">{items.length}</span>
                    </h3>
                    <div className="pt-lane-cards">
                      {items.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="pt-board-card"
                          onClick={() => choose(n.id)}
                          title={"Open " + n.title}
                        >
                          <strong>{n.title}</strong>
                          <span
                            className="pt-board-path"
                            title={pathTo(n, byId)}
                          >
                            <Icon name="folder" size={16} />
                            <span>
                              {ancestors(n, byId)
                                .slice(0, -1)
                                .map((p) => p.title)
                                .join(" / ")}
                            </span>
                          </span>
                          <span className="pt-board-card-bottom">
                            <Pill tone={n.status} />
                            <Icon name="right" size={18} />
                          </span>
                        </button>
                      ))}
                      {!items.length && (
                        <p className="pt-lane-empty">No problems</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      ) : draft ? (
        <form
          className="pt-form pt-editor-page"
          onSubmit={submit}
          aria-label="Problem edit mode"
        >
          {draft.parentId && byId.has(draft.parentId) && (
            <div className="pt-editor-heading">
              <p className="pt-muted">
                {pathTo(byId.get(draft.parentId)!, byId)}
              </p>
            </div>
          )}
          <label className="pt-label">
            Name
            <input
              autoFocus
              required
              maxLength={120}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder={
                draft.parentId === null ? "e.g. Self" : "Name this problem"
              }
              disabled={disabled}
            />
          </label>
          {draft.parentId !== null && (
            <>
              <div className="pt-edit-fields">
                <div className="pt-label">
                  Priority
                  <StyledDropdown
                    className="pt-dropdown"
                    menuClassName="pt-modern-menu pt-priority-menu"
                    value={draft.priority}
                    label="Priority"
                    options={priorityOptions}
                    disabled={disabled}
                    onChange={(v) =>
                      setDraft({ ...draft, priority: v as Priority })
                    }
                    leadingIcon={<Dot tone={draft.priority} />}
                  />
                </div>
                <div className="pt-label">
                  Status
                  <StyledDropdown
                    className="pt-dropdown"
                    menuClassName="pt-modern-menu pt-status-menu"
                    value={draft.status}
                    label="Status"
                    options={statusOptions}
                    disabled={disabled}
                    onChange={(v) =>
                      setDraft({ ...draft, status: v as ProblemStatus })
                    }
                    leadingIcon={<Dot tone={draft.status} />}
                  />
                </div>
              </div>
              <label className="pt-label">
                Notes
                <textarea
                  rows={6}
                  maxLength={4000}
                  disabled={disabled}
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft({ ...draft, notes: e.target.value })
                  }
                  placeholder="What is the problem?"
                />
              </label>
              <label className="pt-label">
                Possible solution
                <textarea
                  rows={6}
                  maxLength={4000}
                  disabled={disabled}
                  value={draft.solution}
                  onChange={(e) =>
                    setDraft({ ...draft, solution: e.target.value })
                  }
                  placeholder="What can I do next?"
                />
              </label>
            </>
          )}
          <div className="pt-form-actions">
            <button
              type="button"
              className="sm-btn"
              onClick={cancelDraft}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sm-btn primary"
              disabled={disabled || !draft.title.trim()}
            >
              <Icon name="check" size={17} /> Save
            </button>
          </div>
        </form>
      ) : deleteNode ? (
        <section
          className="pt-delete-confirm"
          aria-labelledby="pt-delete-title"
        >
          <span className="pt-delete-symbol">
            <Icon name="trash" size={25} />
          </span>
          <h3 id="pt-delete-title">
            Delete {deleteNode.kind === "category" ? "category" : "problem"}?
          </h3>
          <p>
            “{deleteNode.title}” and {deleteCount - 1} nested{" "}
            {deleteCount - 1 === 1 ? "node" : "nodes"} will be removed from the
            current tree. Existing encrypted GitHub history and backups are not
            erased.
          </p>
          <div className="pt-form-actions">
            <button
              type="button"
              className="sm-btn"
              data-pt-cancel-delete
              onClick={() => setDeleting(null)}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="sm-btn pt-danger"
              onClick={() => void removeBranch()}
              disabled={disabled}
            >
              Delete
            </button>
          </div>
        </section>
      ) : selectedNode ? (
        <ProblemReadPage
          node={selectedNode}
          categoryTitle={byId.get(categoryOf(selectedNode, byId))?.title || ""}
          subProblems={children.get(selectedNode.id) || []}
          terminal={!canAddUnder(selectedNode.id, byId)}
          onOpen={choose}
        />
      ) : null}
    </section>
  );
}
