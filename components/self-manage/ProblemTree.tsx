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
  const [view, setView] = useState<"tree" | "priority">("tree");
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("unresolved");
  const [closed, setClosed] = useState<string[]>([]);
  const [priorityClosed, setPriorityClosed] = useState<Priority[]>([]);
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const diagram = useRef<HTMLDivElement>(null);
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
  function choose(id: string) {
    if (draft || deleting) return;
    setSelected(id);
    setLocalError("");
  }
  function startNew(parentId: string | null) {
    if (!canCreate) return;
    if (parentId && pathDepth(parentId) >= MAX_DEPTH) {
      setLocalError("Maximum hierarchy depth reached.");
      return;
    }
    setDeleting(null);
    setLocalError("");
    setDraft(newDraft(parentId));
    if (parentId) {
      setSelected(parentId);
      setClosed((v) => v.filter((id) => id !== parentId));
    }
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
    setSelected(node.id);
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
    if (await save(next)) {
      setSelected(id);
      setDraft(null);
    }
  }
  async function updateProblem(
    node: ProblemNode,
    change: Partial<Pick<ProblemNode, "priority" | "status">>,
  ) {
    if (disabled || draft || deleting) return;
    await save({
      version: 1,
      nodes: tree.nodes.map((n) =>
        n.id === node.id ? { ...node, ...change } : n,
      ),
    });
  }
  async function removeBranch() {
    if (!deleteNode || disabled) return;
    const ids = branchIds(tree, deleteNode.id);
    if (
      await save({
        version: 1,
        nodes: tree.nodes.filter((n) => !ids.has(n.id)),
      })
    ) {
      setDeleting(null);
      setSelected(null);
    }
  }
  function fit() {
    if (!viewport.current || !diagram.current) return;
    // scrollWidth of the inner diagram is its unscaled content width.
    const width = Math.max(1, diagram.current.scrollWidth);
    setZoom(
      Math.max(0.35, Math.min(1, (viewport.current.clientWidth - 24) / width)),
    );
    viewport.current.scrollTo({ left: 0, top: 0 });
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
          (n.kind === "category" ? "pt-category" : "") +
          (selected === n.id ? " selected" : "")
        }
      >
        {hasChildren && (
          <button
            type="button"
            title={closed.includes(n.id) ? "Expand" : "Collapse"}
            aria-label={
              (closed.includes(n.id) ? "Expand " : "Collapse ") + n.title
            }
            className="pt-icon-btn pt-branch-toggle"
            onClick={() => toggle(n.id)}
          >
            <span aria-hidden="true">{closed.includes(n.id) ? "›" : "⌄"}</span>
          </button>
        )}
        <button
          type="button"
          className="pt-node-title"
          onClick={() => choose(n.id)}
          disabled={!!draft || !!deleting}
          aria-pressed={selected === n.id}
          title={n.title}
        >
          {n.kind === "category" ? (
            <Icon name="folder" size={18} />
          ) : (
            <Dot tone={n.priority} />
          )}
          <span>{n.title}</span>
          {n.kind === "problem" && n.status === "resolved" && (
            <Icon name="check" size={14} />
          )}
        </button>
        <button
          type="button"
          className="pt-icon-btn"
          disabled={!canCreate || pathDepth(n.id) >= MAX_DEPTH}
          aria-label={"Add sub-problem to " + n.title}
          title="Add sub-problem"
          onClick={() => startNew(n.id)}
        >
          <Icon name="plus" size={15} />
        </button>
        <button
          type="button"
          className="pt-icon-btn"
          disabled={disabled || !!draft || !!deleting}
          aria-label={"Edit " + n.title}
          title="Edit"
          onClick={() => edit(n)}
        >
          <Icon name="rename" size={15} />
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
  return (
    <section className="sm-card pt-workspace">
      <header className="pt-toolbar">
        <h2>
          <span className="pt-heading-icon" aria-hidden="true">
            <Icon name="folder" size={21} />
          </span>{" "}
          Problem Tree
        </h2>
        <div className="pt-segment" role="group" aria-label="Problem Tree view">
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
            <Icon name="lock" size={16} /> Lock
          </button>
          <button
            type="button"
            className="sm-btn primary"
            disabled={!canCreate}
            onClick={() => startNew(null)}
          >
            <Icon name="plus" size={16} /> Category
          </button>
        </div>
      </header>
      {error && (
        <div className="pt-error" role="alert">
          {error}
          {error.includes("local saving failed") ||
          error.includes("Local storage still failed") ? (
            <button
              type="button"
              className="sm-btn"
              style={{ marginLeft: 8 }}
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
      <div className="pt-body">
        {view === "tree" ? (
          <div
            className="pt-viewport"
            ref={viewport}
            aria-label="Problem tree diagram"
            tabIndex={0}
          >
            <div className="pt-diagram" ref={diagram} style={{ zoom }}>
              <div className="pt-root">
                <Icon name="brand" size={22} /> My problems
              </div>
              {!categories.length ? (
                <div className="pt-empty">
                  <p>No categories yet.</p>
                  <button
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
                      {collapsed ? "›" : "⌄"}
                    </span>
                  </button>
                  {!collapsed &&
                    items.map((n) => (
                      <div
                        className={
                          "pt-priority-row" +
                          (selected === n.id ? " selected" : "")
                        }
                        key={n.id}
                      >
                        <button
                          type="button"
                          className="pt-priority-name"
                          onClick={() => choose(n.id)}
                          disabled={!!draft || !!deleting}
                          title={n.title}
                        >
                          {n.title}
                        </button>
                        <span className="pt-path" title={pathTo(n, byId)}>
                          {pathTo(n, byId)}
                        </span>
                        <div className="pt-row-pills">
                          <Pill tone={n.status} />
                          <Pill tone={n.priority} />
                        </div>
                        <button
                          type="button"
                          className="pt-icon-btn"
                          disabled={disabled || !!draft || !!deleting}
                          aria-label={"Edit " + n.title}
                          onClick={() => edit(n)}
                        >
                          <Icon name="rename" size={16} />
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
        <aside className="pt-details" aria-label="Problem details">
          {draft ? (
            <form className="pt-form" onSubmit={submit}>
              <div className="pt-detail-head">
                <h3>
                  {draft.id ? "Edit" : "New"}{" "}
                  {draft.parentId === null ? "category" : "problem"}
                </h3>
                <button
                  type="button"
                  className="pt-icon-btn"
                  aria-label="Cancel edit"
                  onClick={() => {
                    setDraft(null);
                    setLocalError("");
                  }}
                  disabled={disabled}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
              {draft.parentId && byId.has(draft.parentId) && (
                <p className="pt-muted">
                  {pathTo(byId.get(draft.parentId)!, byId)}
                </p>
              )}
              <label className="pt-label">
                Name
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                  placeholder={
                    draft.parentId === null ? "e.g. Self" : "Name this problem"
                  }
                  disabled={disabled}
                />
              </label>
              {draft.parentId !== null && (
                <>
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
                  <label className="pt-label">
                    Notes
                    <textarea
                      rows={4}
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
                      rows={4}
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
                  onClick={() => {
                    setDraft(null);
                    setLocalError("");
                  }}
                  disabled={disabled}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="sm-btn primary"
                  disabled={disabled || !draft.title.trim()}
                >
                  Save
                </button>
              </div>
            </form>
          ) : deleteNode ? (
            <div className="pt-form">
              <h3>
                Delete {deleteNode.kind === "category" ? "category" : "problem"}
                ?
              </h3>
              <p className="pt-muted">
                “{deleteNode.title}” and {deleteCount - 1} nested{" "}
                {deleteCount - 1 === 1 ? "node" : "nodes"} will be removed from
                the current tree. Existing encrypted GitHub history and backups
                are not erased.
              </p>
              <div className="pt-form-actions">
                <button
                  className="sm-btn"
                  onClick={() => setDeleting(null)}
                  disabled={disabled}
                >
                  Cancel
                </button>
                <button
                  className="sm-btn pt-danger"
                  onClick={() => void removeBranch()}
                  disabled={disabled}
                >
                  Delete
                </button>
              </div>
            </div>
          ) : selectedNode ? (
            <div className="pt-form">
              <div className="pt-detail-head">
                <h3>
                  {selectedNode.kind === "problem" ? (
                    <Dot tone={selectedNode.priority} />
                  ) : (
                    <Icon name="folder" size={19} />
                  )}{" "}
                  {selectedNode.title}
                </h3>
                <button
                  className="pt-icon-btn"
                  disabled={disabled}
                  onClick={() => edit(selectedNode)}
                  aria-label="Edit selected node"
                  title="Edit"
                >
                  <Icon name="rename" size={18} />
                </button>
              </div>
              <p className="pt-muted">{pathTo(selectedNode, byId)}</p>
              {selectedNode.kind === "problem" && (
                <>
                  <div className="pt-label">
                    Priority
                    <StyledDropdown
                      className="pt-dropdown"
                      menuClassName="pt-modern-menu pt-priority-menu"
                      value={selectedNode.priority}
                      label="Priority"
                      options={priorityOptions}
                      disabled={disabled}
                      leadingIcon={<Dot tone={selectedNode.priority} />}
                      onChange={(v) =>
                        void updateProblem(selectedNode, {
                          priority: v as Priority,
                        })
                      }
                    />
                  </div>
                  <div className="pt-label">
                    Status
                    <StyledDropdown
                      className="pt-dropdown"
                      menuClassName="pt-modern-menu pt-status-menu"
                      value={selectedNode.status}
                      label="Status"
                      options={statusOptions}
                      disabled={disabled}
                      leadingIcon={<Dot tone={selectedNode.status} />}
                      onChange={(v) =>
                        void updateProblem(selectedNode, {
                          status: v as ProblemStatus,
                        })
                      }
                    />
                  </div>
                  <div className="pt-label">
                    Notes
                    <div className="pt-note">
                      {selectedNode.notes || "No notes yet."}
                    </div>
                  </div>
                  <div className="pt-label">
                    Possible solution
                    <div className="pt-note">
                      {selectedNode.solution || "No solution yet."}
                    </div>
                  </div>
                </>
              )}
              <button
                className="sm-btn pt-add-child"
                disabled={!canCreate || pathDepth(selectedNode.id) >= MAX_DEPTH}
                onClick={() => startNew(selectedNode.id)}
              >
                <Icon name="plus" size={16} /> Add sub-problem
              </button>
              <button
                className="sm-btn pt-delete"
                disabled={disabled}
                onClick={() => setDeleting(selectedNode.id)}
              >
                <Icon name="trash" size={16} /> Delete{" "}
                {selectedNode.kind === "category" ? "category" : "problem"}
              </button>
            </div>
          ) : (
            <div className="pt-empty pt-detail-empty">
              <Icon name="folder" size={28} />
              <p>Select a category or problem to view its details.</p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
