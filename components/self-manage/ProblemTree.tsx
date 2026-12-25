"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import StyledDropdown from "@/components/ui/StyledDropdown";
import type { ProblemTreeEnvelope } from "@/types/workspace";
import {
  PRIORITIES,
  PROBLEM_STATUSES,
  MAX_NODES,
  MAX_DEPTH,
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

/** A real read-only document, not the edit form in a disabled state.
 * Text stays plain React text: no HTML injection, no URL or storage for it. */
export function ProblemReadPage({
  node,
  categoryTitle,
  subProblems,
  canAdd,
  onOpen,
  onAdd,
}: {
  node: ProblemTreeNode;
  categoryTitle: string;
  subProblems: ProblemTreeNode[];
  canAdd: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <article className="pt-read-page" aria-label="Problem read mode">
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
      {node.kind === "problem" && (
        <>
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
        </>
      )}
      <section
        className="pt-read-section pt-read-children"
        aria-labelledby="pt-sub-heading"
      >
        <div className="pt-read-section-head">
          <h3 id="pt-sub-heading">
            <Icon name="folderPlus" size={23} />
            {node.kind === "category" ? "Problems" : "Sub-problems"}
          </h3>
          <span className="pt-read-child-count">{subProblems.length}</span>
        </div>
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
        <button
          type="button"
          className="sm-btn pt-add-child"
          onClick={onAdd}
          disabled={!canAdd}
        >
          <Icon name="plus" size={17} />
          {node.kind === "category" ? "Add problem" : "Add sub-problem"}
        </button>
      </section>
    </article>
  );
}

function ProblemTreeEditor({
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
  const [priorityClosed, setPriorityClosed] = useState<Priority[]>([]);
  const [zoom, setZoom] = useState(1);
  const [more, setMore] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const diagram = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const moreArea = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const overviewScroll = useRef({ left: 0, top: 0 });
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
    if (screen === "overview" && view === "tree" && viewport.current) {
      // Keep the previous zoom, expansion and scroll position when returning.
      viewport.current.scrollTo(overviewScroll.current);
    } else if (screen === "read") {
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

  function rememberScroll() {
    if (viewport.current)
      overviewScroll.current = {
        left: viewport.current.scrollLeft,
        top: viewport.current.scrollTop,
      };
  }
  function choose(id: string) {
    if (draft || deleting || !byId.has(id)) return;
    rememberScroll();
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
    if (parentId && pathDepth(parentId) >= MAX_DEPTH) {
      setLocalError("Maximum hierarchy depth reached.");
      return;
    }
    rememberScroll();
    setMore(false);
    setLocalError("");
    setDraft(newDraft(parentId));
    if (parentId) setClosed((v) => v.filter((id) => id !== parentId));
  }
  function pathDepth(id: string) {
    let n = byId.get(id),
      depth = 0;
    while (n?.kind === "problem") {
      depth++;
      n = byId.get(n.parentId);
    }
    return depth;
  }
  function edit(node: ProblemTreeNode) {
    if (disabled || draft || deleting) return;
    rememberScroll();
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
  function fit() {
    if (!viewport.current || !diagram.current) return;
    // The inner element has intrinsic width, not a forced 100% min-width.
    // Divide the painted width by the active zoom to get its natural width.
    const naturalWidth = Math.max(
      1,
      diagram.current.getBoundingClientRect().width / zoom,
    );
    const available = Math.max(1, viewport.current.clientWidth - 32);
    const nextZoom = Math.max(
      0.35,
      Math.min(1, Math.floor((available / naturalWidth) * 100) / 100),
    );
    overviewScroll.current = { left: 0, top: 0 };
    setZoom(nextZoom);
    viewport.current.scrollTo(overviewScroll.current);
  }
  function toggle(id: string) {
    setClosed((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  }

  function nodeCard(n: ProblemTreeNode) {
    const hasChildren = !!children.get(n.id)?.length;
    return (
      <div
        className={
          "pt-node " +
          (n.kind === "category" ? "pt-category" : "pt-problem-node")
        }
      >
        {hasChildren ? (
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
            <Icon name={closed.includes(n.id) ? "right" : "down"} size={17} />
          </button>
        ) : (
          <span className="pt-branch-spacer" aria-hidden="true" />
        )}
        <button
          type="button"
          className="pt-node-title"
          onClick={() => choose(n.id)}
          title={"Open " + n.title}
        >
          {n.kind === "category" ? (
            <Icon name="folder" size={20} />
          ) : (
            <Dot tone={n.priority} />
          )}
          <span className="pt-node-copy">{n.title}</span>
          {n.kind === "problem" && n.status === "resolved" && (
            <span className="pt-node-resolved" title="Resolved">
              <Icon name="check" size={15} />
            </span>
          )}
          {n.kind === "problem" && <Pill tone={n.priority} />}
          <span className="pt-node-open" aria-hidden="true">
            <Icon name="right" size={16} />
          </span>
        </button>
        <button
          type="button"
          className="pt-icon-btn"
          disabled={!canCreate || pathDepth(n.id) >= MAX_DEPTH}
          aria-label={"Add sub-problem to " + n.title}
          title={n.kind === "category" ? "Add problem" : "Add sub-problem"}
          onClick={() => startNew(n.id)}
        >
          <Icon name="plus" size={17} />
        </button>
        <button
          type="button"
          className="pt-icon-btn"
          disabled={disabled}
          aria-label={"Edit " + n.title}
          title="Edit"
          onClick={() => edit(n)}
        >
          <Icon name="rename" size={16} />
        </button>
      </div>
    );
  }
  function branches(id: string) {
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
    <section className="sm-card pt-workspace pt-layout-v2" ref={workspace}>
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
              onClick={() => {
                rememberScroll();
                setView("priority");
              }}
            >
              Priority View
            </button>
          </div>
          <div className="pt-toolbar-tools">
            {view === "tree" ? (
              <>
                <button type="button" className="sm-btn" onClick={fit}>
                  Fit view
                </button>
                <div className="pt-zoom">
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((v) =>
                        Math.max(0.35, Math.round((v - 0.1) * 100) / 100),
                      )
                    }
                    disabled={zoom <= 0.35}
                    aria-label="Zoom out"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    title="Reset zoom"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((v) =>
                        Math.min(1.6, Math.round((v + 0.1) * 100) / 100),
                      )
                    }
                    disabled={zoom >= 1.6}
                    aria-label="Zoom in"
                  >
                    +
                  </button>
                </div>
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
              onClick={() => edit(selectedNode)}
              disabled={disabled}
            >
              <Icon name="rename" size={17} /> Edit{" "}
              {selectedNode.kind === "category" ? "category" : "problem"}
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
            <div
              className="pt-viewport"
              ref={viewport}
              aria-label="Problem tree diagram"
              tabIndex={0}
              onScroll={rememberScroll}
            >
              <div className="pt-diagram" ref={diagram} style={{ zoom }}>
                <div className="pt-root">
                  <Icon name="brand" size={26} /> My problems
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
              </div>
            </div>
          ) : (
            <div
              className="pt-priority-list"
              aria-label="Problems ordered by priority"
            >
              {PRIORITIES.map((priority) => {
                const items = filtered.filter((n) => n.priority === priority);
                if (!items.length) return null;
                const collapsed = priorityClosed.includes(priority);
                return (
                  <section
                    key={priority}
                    className={"pt-priority-group " + priority}
                  >
                    <button
                      type="button"
                      className="pt-priority-heading"
                      aria-expanded={!collapsed}
                      onClick={() =>
                        setPriorityClosed((v) =>
                          collapsed
                            ? v.filter((x) => x !== priority)
                            : [...v, priority],
                        )
                      }
                    >
                      <Dot tone={priority} />
                      <strong>{labelFor(priority)}</strong>
                      <span className="pt-count">{items.length}</span>
                      <span className="pt-group-chevron">
                        <Icon name={collapsed ? "right" : "down"} size={18} />
                      </span>
                    </button>
                    {!collapsed &&
                      items.map((n) => (
                        <div className="pt-priority-row" key={n.id}>
                          <button
                            type="button"
                            className="pt-priority-name"
                            title={"Open " + n.title}
                            onClick={() => choose(n.id)}
                          >
                            <Dot tone={n.priority} />
                            <span className="pt-priority-copy">
                              <strong>{n.title}</strong>
                              <span className="pt-path">{pathTo(n, byId)}</span>
                            </span>
                          </button>
                          <div className="pt-row-pills">
                            <Pill tone={n.status} />
                            <Pill tone={n.priority} />
                          </div>
                          <button
                            type="button"
                            className="pt-icon-btn"
                            aria-label={"Edit " + n.title}
                            title="Edit"
                            disabled={disabled}
                            onClick={() => edit(n)}
                          >
                            <Icon name="rename" size={17} />
                          </button>
                          <button
                            type="button"
                            className="pt-icon-btn pt-priority-open"
                            aria-label={"Open " + n.title}
                            title="Open problem"
                            onClick={() => choose(n.id)}
                          >
                            <Icon name="right" size={18} />
                          </button>
                        </div>
                      ))}
                  </section>
                );
              })}
              {!filtered.length && (
                <div className="pt-empty">No problems match these filters.</div>
              )}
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
          canAdd={canCreate && pathDepth(selectedNode.id) < MAX_DEPTH}
          onOpen={choose}
          onAdd={() => startNew(selectedNode.id)}
        />
      ) : null}
    </section>
  );
}
