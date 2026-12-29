import { setPaperImageLayout, type PaperAlign } from "./paper-layout";
import { notifyFocusCompleted } from "./focus-notifications";
import {
  dateKey,
  emptySelfManage,
  finishSession,
  pauseSession,
  remainingMs,
  startSession,
} from "./self-manage";
import {
  EMPTY_ROUTINE,
  activeRoutines,
  changeRoutine,
  markRoutine,
  routinesOn,
  addRoutineProgress,
  setRoutineProgress,
  creditRoutineFocus,
} from "./routine";
import { isSelfManage, isProblemTreeEnvelope } from "./self-manage-schema.cjs";
import type {
  Block,
  FocusSession,
  SelfManageData,
  ProblemTreeEnvelope,
  ImprovementData,
  LifeGoalsData,
  RoutineDraft,
  SelfTask,
  TaskGroup,
  BlockKind,
  Dialog,
  EditorMode,
  LocalMeta,
  NodeKind,
  Notespace,
  PageNode,
  SyncStep,
  WorkspaceNode,
} from "@/types/workspace";
import {
  WorkspaceStorage,
  publishedIndex,
  type StorageStatus,
} from "./storage";
import {
  allPages,
  DEFAULT_NOTESPACE_ID,
  deleteNode,
  findNode,
  firstNode,
  FORMAT,
  id,
  LEGACY_KEY,
  metadata,
  newBlock,
  newNode,
  newNotespace,
  nodePath,
  normalizeTree,
  now,
  pages,
  seedNotespace,
} from "./tree";
import { DEFAULT_SEED_DATA } from "./seed";
import { initialSteps, publishWorkspace } from "./sync";
import { compressImage } from "./images";
import { fingerprint, preparePull } from "./pull";
import {
  appendTableAxis,
  overlayTableCells,
  removeTableAxis as removeAxis,
  type TableAxis,
} from "./table";
import {
  assertNotOlder,
  buildRecoveryBackup,
  readRecoveryBackup,
  type PullRecovery,
  type RecoveryBackup,
  type LocalRecoveryEntry,
} from "./recovery";
import { safeRichHTML, rangeInEditor, type ListStyle } from "./rich-text";
import {
  applyNestedListStyle,
  handleRichTab,
  handleToggleEnter,
} from "./nested-lists";
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
const nameKey = (name: string) => name.trim().normalize("NFC").toLowerCase();
function duplicateName(
  siblings: WorkspaceNode[],
  type: NodeKind,
  title: string,
  excludeId?: string,
) {
  return siblings.some(
    (n) =>
      n.id !== excludeId &&
      n.type === type &&
      nameKey(n.title) === nameKey(title),
  );
}
function duplicateMessage(type: NodeKind) {
  return type === "folder"
    ? "A folder with this name already exists at this level."
    : "A page with this name already exists in this folder.";
}
// Never delete older duplicate notes; for a NEW import only, add a suffix.
function uniqueImportNames(nodes: WorkspaceNode[]) {
  const used = new Set<string>();
  for (const node of nodes) {
    const base =
      node.title.trim() ||
      (node.type === "folder" ? "Untitled Folder" : "Untitled Page");
    let title = base,
      suffix = 2;
    while (used.has(node.type + ":" + nameKey(title)))
      title = base + " (" + suffix++ + ")";
    used.add(node.type + ":" + nameKey(title));
    node.title = title;
    if (node.type === "folder") uniqueImportNames(node.children);
  }
}

/** UI-independent state/controller. React components subscribe to a version, not to DOM globals. */
export class WorkspaceController {
  private listeners = new Set<() => void>();
  private version = 0;
  private started = false;
  private closing?: Promise<void>;
  private captureFailure: string | null = null;
  private loadRequest?: AbortController;
  private knownKeys = new Set<string>();
  private toastTimer?: ReturnType<typeof setTimeout>;
  private imageOperations = 0;
  private editingTitleId: string | null = null;
  private titleDraftPending = false;
  private blockDragging = false;
  private treeDragging = false;
  private richSelection: {
    pageKey: string;
    blockId: string;
    editor: HTMLElement;
    range: Range;
  } | null = null;
  private baseRevision: string | null = null;
  private baseGeneration: number | null = null;
  private baseFingerprint: string | null = null;
  private checkingRemote = false;
  private pulling = false;
  private lastConflictRevision: string | null = null;
  pullNotice = "";
  pullRecovery: PullRecovery | null = null;
  private recoveryAbort?: AbortController;
  pullRecoveryError = "";
  localRecoveryBackups: LocalRecoveryEntry[] = [];
  readonly storage = new WorkspaceStorage((status, error) => {
    this.storageStatus = status;
    if (error) this.showToast(error, "error");
    this.emit();
  });
  notespaces: Notespace[] = [];
  activeNotespaceId = DEFAULT_NOTESPACE_ID;
  activeBlockId: string | null = null;
  mode: EditorMode = "edit";
  view: "workspace" | "github-sync" | "self-manage" = "workspace";
  private returnView: "workspace" | "self-manage" = "workspace";
  selfManage = emptySelfManage();
  focusSession: FocusSession | null = null;
  focusFinished = false;
  search = "";
  rail = false;
  mobileOpen = false;
  ready = false;
  loading = true;
  startupError = "";
  pageError = "";
  storageStatus: StorageStatus = "Loading…";
  dialog: Dialog | null = null;
  toast: { message: string; type: "success" | "error" } | null = null;
  syncing = false;
  syncError = "";
  syncSteps: SyncStep[] = initialSteps();
  lastSyncedAt = "";
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.version;
  getServerSnapshot = () => 0;
  emit() {
    this.version++;
    for (const listener of this.listeners) listener();
  }
  get currentNs() {
    return (
      this.notespaces.find((n) => n.id === this.activeNotespaceId) ||
      this.notespaces[0]
    );
  }
  get tree() {
    return this.currentNs?.treeData || [];
  }
  get activeNodeId() {
    return this.currentNs?.activeNodeId || null;
  }
  get activeNode() {
    return findNode(this.tree, this.activeNodeId);
  }
  get activePage(): PageNode | undefined {
    const p = this.activeNode;
    return p?.type === "page" ? p : undefined;
  }
  get canEdit() {
    return this.ready && !this.syncing && !this.pulling;
  }
  get shouldWarn() {
    return (
      this.ready &&
      (this.storage.pending ||
        !!this.captureFailure ||
        this.syncing ||
        this.pulling ||
        this.imageOperations > 0 ||
        this.titleDraftPending)
    );
  }
  showToast(message: string, type: "success" | "error" = "success") {
    this.toast = { message, type };
    clearTimeout(this.toastTimer);
    this.emit();
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.emit();
    }, 2400);
  }
  private restore(meta: LocalMeta) {
    this.richSelection = null;
    if (meta.selfManage !== undefined && !isSelfManage(meta.selfManage))
      throw Error(
        "Invalid local Self Manage data. Restore a backup before continuing.",
      );
    this.selfManage = meta.selfManage ?? emptySelfManage();
    this.focusSession = meta.focusSession ?? null;
    this.notespaces = meta.notespaces;
    this.activeNotespaceId = meta.activeNotespaceId;
    this.baseRevision = meta.baseRevision ?? null;
    this.baseGeneration = meta.baseGeneration ?? null;
    this.baseFingerprint = meta.baseFingerprint ?? null;
    if (!this.currentNs) throw Error("Workspace contains no Notespace.");
    this.activeNotespaceId = this.currentNs.id;
    this.knownKeys = new Set(allPages(this.notespaces).map((p) => p.key));
    if (this.currentNs.activeNodeId && !this.activeNode)
      this.currentNs.activeNodeId = null;
  }
  private readLegacy(): Notespace[] | null {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const old = JSON.parse(raw);
    const spaces = Array.isArray(old?.notespaces)
      ? old.notespaces
      : Array.isArray(old) && old.every((n) => Array.isArray(n.treeData))
        ? old
        : null;
    if (spaces?.length)
      return spaces.map((ns: Partial<Notespace>) => ({
        id: ns.id || id("ns"),
        name: ns.name || "My Review",
        isDefault: !!ns.isDefault,
        treeData: normalizeTree(ns.treeData),
        activeNodeId: ns.activeNodeId ?? null,
        updatedAt: ns.updatedAt || now(),
      }));
    const data =
      old?.treeData || old?.data || (Array.isArray(old) ? old : null);
    if (!Array.isArray(data))
      throw Error("Legacy data format is unknown. Export a JSON backup first.");
    return [
      {
        id: DEFAULT_NOTESPACE_ID,
        name: "My Review",
        isDefault: true,
        treeData: normalizeTree(data),
        activeNodeId: null,
        updatedAt: now(),
      },
    ];
  }
  async start() {
    if (this.started) return;
    this.started = true;
    if (this.closing) await this.closing;
    try {
      const local = await this.storage.open();
      if (local) this.restore(local);
      else {
        const remote = await publishedIndex();
        if (remote)
          this.restore({
            format: FORMAT,
            notespaces: remote.notespaces,
            selfManage: remote.selfManage,
            activeNotespaceId: remote.activeNotespaceId,
            baseRevision: remote.revision,
            baseGeneration: remote.generation ?? 0,
            baseFingerprint: await fingerprint(
              remote.notespaces,
              remote.selfManage,
            ),
          });
        else {
          this.notespaces = this.readLegacy() || [seedNotespace()];
          this.activeNotespaceId = this.notespaces[0].id;
          if (this.currentNs?.activeNodeId && !this.activeNode)
            this.currentNs.activeNodeId = null;
        }
        this.saveMetadata();
        await this.storage.flush();
      }
      try {
        this.lastSyncedAt =
          JSON.parse(
            localStorage.getItem("vengroth_devreview_github_sync_v1") || "{}",
          ).lastSyncedAt || "";
      } catch {}
      this.ready = true;
      this.storageStatus = "Saved";
      this.loading = false;
      this.emit();
      await this.loadActivePage();
      void this.refreshLocalRecoveryBackups();
      void this.pullLatest();
    } catch (e) {
      this.ready = false;
      this.loading = false;
      this.storageStatus = "Storage unavailable";
      this.startupError = errorMessage(e);
      this.emit();
    }
  }
  async dispose() {
    this.started = false;
    this.clearPullRecovery();
    this.richSelection = null;
    this.blockDragging = false;
    this.treeDragging = false;
    this.loadRequest?.abort();
    clearTimeout(this.toastTimer);
    this.closing = this.storage.close();
    await this.closing;
  }
  private saveMetadata() {
    try {
      const next = new Set<string>();
      for (const p of allPages(this.notespaces)) {
        next.add(p.key);
        if (!this.knownKeys.has(p.key) && p.blocks) this.storage.queuePage(p);
      }
      this.knownKeys = next;
      const meta: LocalMeta = {
        format: FORMAT,
        notespaces: metadata(this.notespaces),
        selfManage: this.selfManage,
        focusSession: this.focusSession,
        activeNotespaceId: this.activeNotespaceId,
        baseRevision: this.baseRevision,
        baseGeneration: this.baseGeneration,
        baseFingerprint: this.baseFingerprint,
      };
      this.storage.queueMeta(meta, next);
    } catch (e) {
      this.captureFailure = errorMessage(e);
      this.storageStatus = "Save failed";
      this.showToast(this.captureFailure, "error");
    }
    this.emit();
  }
  private savePage(p: PageNode) {
    const count = p.blocks?.length || 0,
      date = new Date().toLocaleDateString();
    const metadataChanged = p.blockCount !== count || p.updatedAt !== date;
    p.blockCount = count;
    p.updatedAt = date;
    try {
      this.storage.queuePage(p);
      if (metadataChanged) this.saveMetadata();
    } catch (e) {
      this.captureFailure = errorMessage(e);
      this.storageStatus = "Save failed";
      this.showToast(this.captureFailure, "error");
    }
    this.emit();
  }
  private releasePages() {
    if (this.captureFailure) return; // keep in-memory notes available for backup after failed capture
    const active = this.activePage;
    for (const p of allPages(this.notespaces))
      if (p !== active && p.blocks) delete p.blocks;
  }
  async loadActivePage() {
    this.loadRequest?.abort();
    this.pageError = "";
    const p = this.activePage;
    this.releasePages();
    this.emit();
    if (!p || p.blocks || this.view !== "workspace") return;
    const controller = new AbortController();
    this.loadRequest = controller;
    try {
      const blocks = await this.storage.pageData(p, false, controller.signal);
      if (
        controller.signal.aborted ||
        p !== this.activePage ||
        this.view !== "workspace"
      )
        return;
      p.blocks = blocks;
      p.blockCount = blocks.length;
      this.emit();
    } catch (e) {
      if (!controller.signal.aborted) {
        this.pageError = errorMessage(e);
        this.emit();
      }
    }
  }
  selectNode(id: string | null) {
    if (!this.canEdit || !this.currentNs) return;
    const n = findNode(this.tree, id);
    if (id && !n) return;
    if (n?.type === "folder")
      n.expanded = id === this.activeNodeId ? !n.expanded : true;
    this.currentNs.activeNodeId = id;
    this.view = "workspace";
    this.activeBlockId = null;
    if (n?.type === "page") this.mobileOpen = false;
    this.saveMetadata();
    void this.loadActivePage();
  }
  toggleFolder(n: WorkspaceNode) {
    if (this.canEdit && n.type === "folder") {
      n.expanded = !n.expanded;
      this.saveMetadata();
    }
  }
  back() {
    const path = nodePath(this.tree, this.activeNodeId);
    this.selectNode(path.length > 1 ? path[path.length - 2].id : null);
  }
  switchNotespace(id: string) {
    if (
      !this.canEdit ||
      !this.notespaces.some((n) => n.id === id) ||
      id === this.activeNotespaceId
    )
      return;
    this.activeNotespaceId = id;
    this.currentNs.activeNodeId = null;
    this.activeBlockId = null;
    this.view = "workspace";
    this.saveMetadata();
    void this.loadActivePage();
    this.showToast('Switched to Notespace "' + this.currentNs.name + '"');
  }
  setSearch(value: string) {
    this.search = value;
    this.emit();
  }
  toggleRail() {
    this.rail = !this.rail;
    this.emit();
  }
  setMobile(open: boolean) {
    this.mobileOpen = open;
    this.emit();
  }
  setMode(mode: EditorMode) {
    if (this.canEdit) {
      this.richSelection = null;
      this.mode = mode;
      this.emit();
    }
  }
  setActiveBlock(id: string | null) {
    if (id === this.activeBlockId) return;
    this.richSelection = null;
    this.activeBlockId = id;
    this.emit();
  }
  toggleSync() {
    if (!this.canEdit) return;
    if (this.view === "github-sync") this.view = this.returnView;
    else {
      this.returnView = this.view;
      this.view = "github-sync";
    }
    this.mobileOpen = false;
    this.syncError = "";
    this.emit();
    if (this.view === "workspace") void this.loadActivePage();
    else if (this.view === "github-sync")
      void this.refreshLocalRecoveryBackups();
  }
  closeSync() {
    if (this.view === "github-sync") this.toggleSync();
  }
  openNode(parentId: string | null, nodeType: NodeKind = "folder") {
    if (this.canEdit) {
      this.dialog = { kind: "node", parentId, nodeType, name: "" };
      this.emit();
    }
  }
  renameNode(id: string) {
    const n = findNode(this.tree, id);
    if (n && this.canEdit) {
      this.dialog = {
        kind: "node",
        nodeType: n.type,
        parentId: null,
        renameId: id,
        name: n.title,
      };
      this.emit();
    }
  }
  private siblingsOf(nodeId: string) {
    const path = nodePath(this.tree, nodeId);
    const parent = path[path.length - 2];
    return parent?.type === "folder" ? parent.children : this.tree;
  }
  beginTreeDrag() {
    this.treeDragging = true;
  }
  endTreeDrag() {
    this.treeDragging = false;
  }
  nodeMoveError(nodeId: string, parentId: string | null): string {
    if (!this.canEdit || !this.currentNs || this.dialog)
      return "Workspace is busy.";
    const path = nodePath(this.tree, nodeId);
    const node = path.at(-1);
    if (!node) return "This item no longer exists.";
    const parentPath = parentId === null ? [] : nodePath(this.tree, parentId);
    const parent = parentPath.at(-1);
    if (parentId !== null && parent?.type !== "folder")
      return "Drop into a folder or the Notespace root.";
    if (parentPath.some((n) => n.id === nodeId))
      return "A folder cannot be moved into itself or its descendants.";
    if ((path.at(-2)?.id ?? null) === parentId)
      return "Already in this folder.";
    const destination = parent?.type === "folder" ? parent.children : this.tree;
    if (duplicateName(destination, node.type, node.title, node.id))
      return duplicateMessage(node.type);
    return "";
  }
  moveNode(nodeId: string, parentId: string | null): boolean {
    const error = this.nodeMoveError(nodeId, parentId);
    if (error) {
      if (error !== "Already in this folder.") this.showToast(error, "error");
      return false;
    }
    const node = findNode(this.tree, nodeId)!;
    const source = this.siblingsOf(nodeId);
    const parentPath = parentId === null ? [] : nodePath(this.tree, parentId);
    const parent = parentPath.at(-1);
    const destination = parent?.type === "folder" ? parent.children : this.tree;
    const index = source.indexOf(node);
    if (index < 0) return false;
    // Transfer the original object, not a copy. All descendant IDs, page keys,
    // revisions, image references and cached page bodies stay intact.
    source.splice(index, 1);
    destination.push(node);
    for (const ancestor of parentPath)
      if (ancestor.type === "folder") ancestor.expanded = true;
    this.saveMetadata();
    this.showToast(
      'Moved "' +
        node.title +
        '" to ' +
        (parent ? '"' + parent.title + '"' : "Notespace root"),
    );
    return true;
  }
  titleError(node: WorkspaceNode, title: string) {
    if (!title.trim()) return "Enter a name.";
    // Existing duplicate names are left intact until the user renames them.
    if (nameKey(title) === nameKey(node.title)) return "";
    return duplicateName(this.siblingsOf(node.id), node.type, title, node.id)
      ? duplicateMessage(node.type)
      : "";
  }
  get nodeNameError() {
    const d = this.dialog;
    if (d?.kind !== "node" || !d.name.trim()) return "";
    if (d.renameId) {
      const node = findNode(this.tree, d.renameId);
      return node
        ? this.titleError(node, d.name)
        : "This item no longer exists.";
    }
    const parent = d.parentId ? findNode(this.tree, d.parentId) : null;
    if (d.parentId && parent?.type !== "folder")
      return "Parent folder no longer exists.";
    const siblings = parent?.type === "folder" ? parent.children : this.tree;
    return duplicateName(siblings, d.nodeType, d.name)
      ? duplicateMessage(d.nodeType)
      : "";
  }
  setNodeType(type: NodeKind) {
    if (this.dialog?.kind === "node") {
      this.dialog.nodeType = type;
      this.emit();
    }
  }
  openNotespace(action: "create" | "rename") {
    if (!this.canEdit) return;
    this.dialog = {
      kind: "notespace",
      action,
      name: action === "rename" ? this.currentNs?.name || "" : "",
    };
    this.emit();
  }
  async importJSON(file: File) {
    if (!this.canEdit) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!this.canEdit) return;
      if (parsed?.format === "vbook-self-manage-v1") {
        if (!isSelfManage(parsed.data))
          throw Error("Invalid Self Manage backup.");
        this.confirmation(
          "Import Self Manage JSON?",
          "Replace Self Manage data? If this backup contains an encrypted Problem Tree it will replace the current one. Older backups without it preserve the current Problem Tree. Improvement and My Quotes and Life Goals are replaced only if their respective fields are present in the backup. Notes and active timer stay unchanged.",
          () => {
            if (this.updateSelfManage(structuredClone(parsed.data))) {
              this.openSelfManage();
              this.showToast("Self Manage imported");
            }
          },
        );
        return;
      }
      const recovery = readRecoveryBackup(parsed);
      if (recovery) {
        this.confirmation(
          "Import recovery backup?",
          "Create " +
            recovery.notespaces.length +
            " new recovered Notespaces without replacing existing notes." +
            (recovery.unavailable.length
              ? " Previously unavailable published files are marked in the backup."
              : ""),
          () => this.importRecovery(recovery),
        );
        return;
      }
      const imported = Array.isArray(parsed) ? parsed : parsed.data;
      if (!Array.isArray(imported)) throw Error("Invalid JSON structure");
      const name =
        typeof parsed.notespaceName === "string"
          ? parsed.notespaceName + " (Imported)"
          : file.name.replace(/\.json$/i, "").replace(/[_-]+/g, " ") +
            " (Imported)";
      this.dialog = { kind: "notespace", action: "import", name, imported };
      this.emit();
    } catch (e) {
      this.showToast("Invalid JSON backup: " + errorMessage(e), "error");
    }
  }
  private importRecovery(backup: RecoveryBackup) {
    if (!this.canEdit) return;
    try {
      const used = new Set(this.notespaces.map((ns) => nameKey(ns.name)));
      const imported = backup.notespaces.map((saved) => {
        const base = (saved.name.trim() || "Notespace") + " (Recovered)";
        let name = base,
          suffix = 2;
        while (used.has(nameKey(name))) name = base + " " + suffix++;
        used.add(nameKey(name));
        const treeData = normalizeTree(saved.data, true);
        uniqueImportNames(treeData);
        return {
          id: id("ns"),
          name,
          isDefault: false,
          treeData,
          activeNodeId: firstNode(treeData),
          updatedAt: now(),
        };
      });
      this.notespaces.push(...imported);
      this.activeNotespaceId = imported[0].id;
      this.activeBlockId = null;
      this.view = "workspace";
      this.saveMetadata();
      void this.loadActivePage();
      this.showToast("Imported " + imported.length + " recovered Notespaces");
    } catch (e) {
      this.showToast("Recovery import failed: " + errorMessage(e), "error");
    }
  }
  setDialogName(name: string) {
    if (this.dialog?.kind === "node" || this.dialog?.kind === "notespace") {
      this.dialog.name = name;
      this.emit();
    }
  }
  closeDialog() {
    this.dialog = null;
    this.emit();
  }
  submitDialog() {
    if (!this.canEdit || !this.dialog) return;
    const d = this.dialog;
    if (d.kind === "confirm") {
      this.closeDialog();
      d.confirm();
      return;
    }
    const name = d.name.trim();
    if (!name) return;
    if (d.kind === "node") {
      if (this.nodeNameError) {
        this.showToast(this.nodeNameError, "error");
        return;
      }
      if (d.renameId) {
        const node = findNode(this.tree, d.renameId);
        if (node) node.title = name;
        this.closeDialog();
        this.saveMetadata();
        this.showToast("Renamed");
        return;
      }
      const node = newNode(d.nodeType, name);
      if (d.parentId) {
        const parent = findNode(this.tree, d.parentId);
        if (parent?.type !== "folder") {
          this.showToast("Parent folder no longer exists.", "error");
          return;
        }
        parent.children.push(node);
        parent.expanded = true;
      } else this.tree.push(node);
      // Stay in the parent after creating either a folder or a page.
      this.currentNs.activeNodeId = d.parentId;
      this.view = "workspace";
      this.activeBlockId = null;
      this.closeDialog();
      this.saveMetadata();
      void this.loadActivePage();
      this.showToast("Created " + node.type + ' "' + name + '"');
    } else {
      if (d.action === "rename") {
        this.currentNs.name = name;
        this.closeDialog();
        this.saveMetadata();
        this.showToast('Renamed Notespace to "' + name + '"');
        return;
      }
      const ns =
        d.action === "import"
          ? {
              id: id("ns"),
              name,
              isDefault: false,
              treeData: normalizeTree(d.imported, true),
              activeNodeId: null,
              updatedAt: now(),
            }
          : newNotespace(name);
      if (d.action === "import") {
        uniqueImportNames(ns.treeData);
        ns.activeNodeId = firstNode(ns.treeData);
      }
      this.notespaces.push(ns);
      this.activeNotespaceId = ns.id;
      this.activeBlockId = null;
      this.view = "workspace";
      this.closeDialog();
      this.saveMetadata();
      void this.loadActivePage();
      this.showToast(
        (d.action === "import"
          ? "Imported into new Notespace "
          : "Created Notespace ") +
          '"' +
          name +
          '"',
      );
    }
  }
  private confirmation(
    title: string,
    description: string,
    confirm: () => void,
    selfManageAction?: "complete-task" | "delete-group" | "delete-routine",
  ) {
    if (this.canEdit && (!selfManageAction || !this.dialog)) {
      this.dialog = {
        kind: "confirm",
        title,
        description,
        confirm,
        selfManageAction,
      };
      this.emit();
    }
  }
  requestDeleteNode(node: WorkspaceNode) {
    this.confirmation(
      node.type === "folder" ? "Delete Folder?" : "Delete Lesson Page?",
      node.type === "folder"
        ? 'Delete folder "' +
            node.title +
            '" and all nested folders and pages inside it?'
        : 'Delete lesson page "' + node.title + '"?',
      () => {
        deleteNode(this.tree, node.id);
        if (this.activeNodeId && !this.activeNode)
          this.currentNs.activeNodeId = null;
        this.activeBlockId = null;
        this.saveMetadata();
        void this.loadActivePage();
        this.showToast('Deleted "' + node.title + '"');
      },
    );
  }
  requestDeleteNotespace() {
    const ns = this.currentNs;
    if (!ns) return;
    this.confirmation(
      "Delete Notespace?",
      'Delete Notespace "' +
        ns.name +
        '" and all folders and pages inside it? ' +
        (this.notespaces.length === 1
          ? "An empty My Review workspace will be created."
          : "Your other Notespaces remain untouched."),
      () => {
        this.notespaces = this.notespaces.filter((n) => n.id !== ns.id);
        if (!this.notespaces.length)
          this.notespaces = [
            {
              id: id("ns"),
              name: "My Review",
              isDefault: true,
              treeData: [],
              activeNodeId: null,
              updatedAt: now(),
            },
          ];
        const fallback =
          this.notespaces.find((n) => n.isDefault) || this.notespaces[0];
        fallback.isDefault = true;
        this.activeNotespaceId = fallback.id;
        this.activeBlockId = null;
        this.saveMetadata();
        void this.loadActivePage();
        this.showToast('Deleted Notespace "' + ns.name + '"');
      },
    );
  }
  resetDemo() {
    this.confirmation(
      "Reset Active Notespace?",
      'Reset "' +
        this.currentNs?.name +
        '" to the default SE curriculum? Other Notespaces stay untouched.',
      () => {
        this.currentNs.treeData = normalizeTree(DEFAULT_SEED_DATA, true);
        this.currentNs.activeNodeId = null;
        this.activeBlockId = null;
        this.saveMetadata();
        void this.loadActivePage();
        this.showToast("Restored default curriculum");
      },
    );
  }
  beginTitleEdit(nodeId: string) {
    if (this.canEdit) {
      this.editingTitleId = nodeId;
      this.titleDraftPending = false;
    }
  }
  markTitleDraft(nodeId: string, pending: boolean) {
    if (this.editingTitleId === nodeId) this.titleDraftPending = pending;
  }
  endTitleEdit(nodeId: string) {
    if (this.editingTitleId === nodeId) {
      this.editingTitleId = null;
      this.titleDraftPending = false;
    }
  }
  setTitle(title: string) {
    const n = this.activeNode;
    if (!n || !this.canEdit) return false;
    const error = this.titleError(n, title);
    if (error) {
      this.showToast(error, "error");
      return false;
    }
    const name = title.trim();
    if (name === n.title) return true;
    n.title = name;
    if (n.type === "page") n.updatedAt = new Date().toLocaleDateString();
    this.saveMetadata();
    return true;
  }
  setSubtitle(subtitle: string) {
    const p = this.activePage;
    if (p && this.canEdit) {
      p.subtitle = subtitle;
      this.saveMetadata();
    }
  }
  addBlock(kind: BlockKind, afterSelected = false) {
    const p = this.activePage;
    if (!p?.blocks || !this.canEdit) return;
    const b = newBlock(kind);
    const index = afterSelected
      ? p.blocks.findIndex((item) => item.id === this.activeBlockId)
      : -1;
    if (index >= 0) p.blocks.splice(index + 1, 0, b);
    else p.blocks.push(b);
    this.activeBlockId = b.id;
    this.savePage(p);
    setTimeout(
      () =>
        document
          .getElementById(
            kind === "text"
              ? "block-editor-" + b.id
              : kind === "code"
                ? "code-textarea-" + b.id
                : kind === "command"
                  ? "command-editor-" + b.id
                  : kind === "table"
                    ? "table-cell-" + b.id + "-0-0"
                    : "",
          )
          ?.focus(),
      30,
    );
  }
  /** Start writing at a blank area without requiring a visible Text Note box. */
  writeOnPaper(beforeId?: string) {
    const p = this.activePage;
    if (
      !p?.blocks ||
      !this.canEdit ||
      this.mode !== "edit" ||
      this.dialog ||
      this.view !== "workspace"
    )
      return;
    const blocks = p.blocks;
    const index = beforeId
      ? blocks.findIndex((b) => b.id === beforeId)
      : blocks.length;
    if (index < 0) return;
    const prev = blocks[index - 1];
    const isPaired = (id: string) =>
      blocks.some((b) => b.type === "image" && b.paperLayout?.textId === id);
    let block = prev?.type === "text" && !isPaired(prev.id) ? prev : null;
    if (!block) {
      const next = blocks[index];
      if (next?.type === "text" && !isPaired(next.id) && !next.content.trim())
        block = next;
    }
    if (!block) {
      const created = newBlock("text");
      if (created.type !== "text") return;
      blocks.splice(index, 0, created);
      block = created;
      this.savePage(p);
    }
    const blockId = block.id;
    this.setActiveBlock(blockId);
    // The new node may not be mounted until the next React paint.
    requestAnimationFrame(() => {
      if (this.activePage !== p || this.mode !== "edit" || !this.canEdit)
        return;
      const editor = document.getElementById("block-editor-" + blockId);
      if (!editor?.isContentEditable) return;
      editor.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      // A blank area below text means a new paragraph, not the end of its last sentence.
      if (
        editor.textContent?.trim() &&
        !editor.lastElementChild?.matches("p:empty,div:empty") &&
        !editor.lastElementChild?.matches(
          "p:has(> br:only-child),div:has(> br:only-child)",
        )
      ) {
        // Leave lists/toggles intact: append a plain paragraph outside them.
        const paragraph = document.createElement("p");
        paragraph.append(document.createElement("br"));
        editor.append(paragraph);
        range.selectNodeContents(paragraph);
        range.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(range);
        this.commitRichText(blockId, editor);
      }
      this.rememberRichSelection();
    });
  }

  setImageLayout(imageId: string, side: PaperAlign) {
    const p = this.activePage;
    if (!p?.blocks || !this.canEdit || this.mode !== "edit" || this.dialog)
      return;
    if (!p.blocks.some((b) => b.id === imageId && b.type === "image")) return;
    const textId = setPaperImageLayout(p.blocks, imageId, side, () => {
      const b = newBlock("text");
      if (b.type !== "text") throw Error("Expected text block");
      return b;
    });
    this.richSelection = null;
    this.activeBlockId = imageId;
    this.savePage(p);
    if (textId) {
      requestAnimationFrame(() => {
        if (this.activePage !== p || !this.canEdit || this.mode !== "edit")
          return;
        const editor = document.getElementById("block-editor-" + textId);
        if (!editor?.isContentEditable) return;
        editor.focus({ preventScroll: true });
        const r = document.createRange();
        r.selectNodeContents(editor);
        r.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(r);
        this.rememberRichSelection();
      });
    }
  }

  applyParagraphStyle(tag: string) {
    if (!["p", "h1", "h2", "h3", "h4"].includes(tag)) return false;
    const target = this.richTarget();
    if (!target || !this.restoreRichRange(target)) {
      this.showToast("Click inside the paper first.", "error");
      return false;
    }
    document.execCommand("formatBlock", false, tag);
    const range = rangeInEditor(target.editor);
    if (range) {
      // Only restyle the selected paragraph(s). Legacy font sizes elsewhere survive.
      const lines = Array.from(
        target.editor.querySelectorAll<HTMLElement>(tag),
      ).filter((line) =>
        range.collapsed
          ? line.contains(range.startContainer)
          : range.intersectsNode(line),
      );
      for (const line of lines) {
        line.setAttribute("data-vbook-paragraph", tag);
        for (const el of [
          line,
          ...Array.from(
            line.querySelectorAll<HTMLElement>("[style],font[size]"),
          ),
        ]) {
          el.style.removeProperty("font-size");
          if (el.tagName === "FONT") el.removeAttribute("size");
        }
      }
    }
    this.commitRichText(target.blockId, target.editor);
    this.rememberRichSelection();
    return true;
  }

  updateBlock(id: string, patch: Partial<Block>) {
    const p = this.activePage,
      b = p?.blocks?.find((b) => b.id === id);
    if (p && b && this.canEdit) {
      Object.assign(b, patch);
      this.savePage(p);
    }
  }
  private editableTable(id: string) {
    const page = this.activePage;
    const block = page?.blocks?.find((b) => b.id === id);
    return this.canEdit &&
      this.mode === "edit" &&
      this.view === "workspace" &&
      !this.dialog &&
      page &&
      block?.type === "table"
      ? { page, block }
      : null;
  }

  setTableCell(id: string, row: number, column: number, value: string) {
    const target = this.editableTable(id);
    if (
      !target ||
      !Number.isInteger(row) ||
      !Number.isInteger(column) ||
      typeof target.block.rows[row]?.[column] !== "string" ||
      target.block.rows[row][column] === value
    )
      return;
    const rows = target.block.rows.map((cells, r) =>
      r === row ? cells.map((cell, c) => (c === column ? value : cell)) : cells,
    );
    target.block.rows = rows;
    this.savePage(target.page);
  }

  addTableAxis(id: string, axis: TableAxis) {
    const target = this.editableTable(id);
    if (!target) return;
    try {
      target.block.rows = appendTableAxis(target.block.rows, axis);
      this.savePage(target.page);
    } catch (e) {
      this.showToast(errorMessage(e), "error");
    }
  }

  toggleTableHeader(id: string) {
    const target = this.editableTable(id);
    if (!target) return;
    target.block.header = !target.block.header;
    this.savePage(target.page);
  }

  requestRemoveTableAxis(id: string, axis: TableAxis, index: number) {
    const target = this.editableTable(id);
    if (!target) return;
    const original = target.block.rows;
    const rows = removeAxis(original, axis, index);
    if (rows === original) return;
    this.confirmation(
      "Delete " + axis + " " + (index + 1) + "?",
      "Remove this " + axis + " and all its cells from the table?",
      () => {
        const current = this.editableTable(id);
        if (
          !current ||
          current.page !== target.page ||
          current.block !== target.block ||
          current.block.rows !== original
        )
          return;
        current.block.rows = rows;
        this.savePage(current.page);
        this.showToast("Table " + axis + " removed");
      },
    );
  }

  pasteTableCells(id: string, row: number, column: number, matrix: string[][]) {
    const target = this.editableTable(id);
    if (!target) return;
    try {
      const original = target.block.rows;
      const next = overlayTableCells(original, matrix, row, column);
      const apply = () => {
        const current = this.editableTable(id);
        if (
          !current ||
          current.page !== target.page ||
          current.block !== target.block ||
          current.block.rows !== original
        )
          return;
        current.block.rows = next.rows;
        this.savePage(current.page);
        this.showToast("Table cells pasted");
      };
      if (next.overwritten)
        this.confirmation(
          "Replace " + next.overwritten + " filled cells?",
          "Pasting this table will replace the existing cells in the selected area.",
          apply,
        );
      else apply();
    } catch (e) {
      this.showToast(errorMessage(e), "error");
    }
  }

  removeBlock(id: string) {
    const p = this.activePage,
      block = p?.blocks?.find((b) => b.id === id);
    if (!p?.blocks || !block || !this.canEdit) return;
    const name =
      block.type === "image"
        ? "image"
        : block.type === "code"
          ? block.language === "command"
            ? "command block"
            : "code block"
          : block.type === "table"
            ? "table"
            : "text note";
    this.confirmation(
      "Delete " + name + "?",
      "Remove this " +
        name +
        " from the lesson? This cannot be undone after saving.",
      () => {
        if (this.activePage !== p || !p.blocks || !this.canEdit) return;
        p.blocks = p.blocks.filter((b) => b.id !== id);
        if (this.activeBlockId === id) this.activeBlockId = null;
        this.savePage(p);
        this.showToast("Block removed");
      },
    );
  }
  beginBlockDrag() {
    this.blockDragging = true;
  }
  endBlockDrag() {
    this.blockDragging = false;
  }
  reorderBlock(id: string, targetId: string, after: boolean) {
    const p = this.activePage;
    if (!p?.blocks || !this.canEdit || id === targetId) return;
    const from = p.blocks.findIndex((b) => b.id === id);
    const target = p.blocks.findIndex((b) => b.id === targetId);
    if (from < 0 || target < 0) return;
    const to = target + (after ? 1 : 0) - (from < target ? 1 : 0);
    if (from === to) return;
    const [block] = p.blocks.splice(from, 1);
    p.blocks.splice(to, 0, block);
    this.activeBlockId = id;
    this.savePage(p);
  }
  moveBlock(id: string, offset: number) {
    const p = this.activePage;
    if (!p?.blocks || !this.canEdit) return;
    const i = p.blocks.findIndex((b) => b.id === id),
      to = i + offset;
    if (i < 0 || to < 0 || to >= p.blocks.length) return;
    [p.blocks[i], p.blocks[to]] = [p.blocks[to], p.blocks[i]];
    this.savePage(p);
  }
  /** Save only sanitized HTML; do not rewrite the live DOM or its caret on each keystroke. */
  commitRichText(blockId: string, editor: HTMLElement) {
    const block = this.activePage?.blocks?.find((b) => b.id === blockId);
    if (block?.type !== "text" || !this.canEdit) return;
    const content = safeRichHTML(editor.innerHTML);
    if (content !== block.content) this.updateBlock(blockId, { content });
  }

  /** Remember only a selection inside the active editable text note, never across notes. */
  rememberRichSelection() {
    if (!this.canEdit || this.mode !== "edit" || this.view !== "workspace")
      return;
    const p = this.activePage;
    const b = p?.blocks?.find(
      (block) => block.id === this.activeBlockId && block.type === "text",
    );
    if (!p || !b) {
      this.richSelection = null;
      return;
    }
    const editor = document.getElementById("block-editor-" + b.id);
    if (!editor?.isContentEditable) return;
    // Menus and native color pickers can temporarily move browser focus.
    if (
      document.activeElement !== editor &&
      !editor.contains(document.activeElement)
    )
      return;
    const range = rangeInEditor(editor);
    this.richSelection = range
      ? { pageKey: p.key, blockId: b.id, editor, range: range.cloneRange() }
      : null;
  }

  private richTarget() {
    if (!this.canEdit || this.mode !== "edit" || this.view !== "workspace")
      return null;
    this.rememberRichSelection();
    const r = this.richSelection;
    if (
      !r ||
      r.pageKey !== this.activePage?.key ||
      r.blockId !== this.activeBlockId ||
      !r.editor.isConnected ||
      !r.editor.isContentEditable ||
      !r.editor.contains(r.range.startContainer) ||
      !r.editor.contains(r.range.endContainer)
    )
      return null;
    return r;
  }

  private restoreRichRange(
    target: NonNullable<ReturnType<WorkspaceController["richTarget"]>>,
  ) {
    const selection = window.getSelection();
    if (!selection) return false;
    const range = target.range.cloneRange();
    target.editor.focus({ preventScroll: true });
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  private formatRange(command: string, value?: string, selectionOnly = false) {
    const target = this.richTarget();
    if (
      !target ||
      (selectionOnly && target.range.collapsed) ||
      !this.restoreRichRange(target)
    )
      return false;
    // Native contenteditable commands preserve normal browser undo and split selected spans.
    if (command === "foreColor" || command === "hiliteColor")
      document.execCommand("styleWithCSS", false, "true");
    const changed = document.execCommand(command, false, value);
    this.commitRichText(target.blockId, target.editor);
    this.rememberRichSelection();
    return changed;
  }

  applyStyle(prop: "color" | "fontSize", value: string) {
    const p = this.activePage;
    if (!p?.blocks || !this.canEdit) return;
    // A table contains plain-text cells; formatting it must not change another note.
    if (
      p.blocks.some(
        (block) => block.id === this.activeBlockId && block.type === "table",
      )
    ) {
      this.showToast("Table cells use plain text.", "error");
      return;
    }
    if (this.activeBlockId === "PAGE_TITLE" && prop === "color") {
      p.titleColor = value;
      this.saveMetadata();
      return;
    }
    if (prop === "color") {
      const target = this.richTarget();
      if (!target) {
        const selection = window.getSelection();
        // Never convert a non-collapsed selection spanning editing areas into a whole-block color change.
        if (selection && !selection.isCollapsed && selection.rangeCount) {
          const r = selection.getRangeAt(0);
          const inNote = (node: Node) =>
            (node instanceof Element ? node : node.parentElement)?.closest(
              ".rich-editor[contenteditable]",
            );
          if (inNote(r.startContainer) || inNote(r.endContainer)) {
            this.showToast("Select text within a single note first.", "error");
            return;
          }
        }
      }
      if (target && !target.range.collapsed) {
        if (!this.formatRange("foreColor", value, true))
          this.showToast("Select the text again to apply color.", "error");
        return; // A selected range must never accidentally recolor the entire note.
      }
    }
    const b =
      p.blocks.find((b) => b.type === "text" && b.id === this.activeBlockId) ||
      p.blocks.find((b) => b.type === "text");
    if (b?.type === "text") {
      b[prop] = value;
      this.savePage(p);
    } else if (prop === "color") {
      p.titleColor = value;
      this.saveMetadata();
    }
  }

  highlightText(value: string) {
    if (!this.formatRange("hiliteColor", value, true))
      this.showToast("Select text inside a note first.", "error");
  }

  richCommand(cmd: string) {
    this.formatRange(cmd);
  }

  applyListStyle(style: ListStyle) {
    const target = this.richTarget();
    if (!target || !this.restoreRichRange(target)) {
      this.showToast(
        "Select text or place the caret inside a note first.",
        "error",
      );
      return;
    }
    if (!applyNestedListStyle(target.editor, style)) {
      this.showToast(
        style === "toggle"
          ? "Choose one main point or paragraph at a time."
          : "Choose a list item or a line of text.",
        "error",
      );
      return;
    }
    this.commitRichText(target.blockId, target.editor);
    this.rememberRichSelection();
  }
  richTab(blockId: string, editor: HTMLElement, backwards: boolean) {
    if (!this.canEdit || this.mode !== "edit" || this.activeBlockId !== blockId)
      return false;
    if (!handleRichTab(editor, backwards)) return false;
    this.commitRichText(blockId, editor);
    this.rememberRichSelection();
    return true;
  }
  richEnter(blockId: string, editor: HTMLElement) {
    if (!this.canEdit || this.mode !== "edit" || this.activeBlockId !== blockId)
      return false;
    if (!handleToggleEnter(editor)) return false;
    this.commitRichText(blockId, editor);
    this.rememberRichSelection();
    return true;
  }

  async copyCode(code: string, filename: string) {
    try {
      await navigator.clipboard.writeText(code);
      this.showToast("Copied " + filename);
    } catch {
      const el = document.createElement("textarea");
      el.value = code;
      el.style.position = "fixed";
      el.style.left = "-9999px";
      document.body.appendChild(el);
      el.select();
      try {
        if (!document.execCommand("copy")) throw Error();
        this.showToast("Copied " + filename);
      } catch {
        this.showToast("Failed to copy code", "error");
      } finally {
        el.remove();
      }
    }
  }
  async insertImage(file: File, targetId?: string) {
    const p = this.activePage;
    if (!p?.blocks || !this.canEdit) {
      this.showToast("Open a Lesson Page first to insert images.", "error");
      return;
    }
    this.imageOperations++;
    try {
      const src = await compressImage(file);
      if (p !== this.activePage || !p.blocks || !this.canEdit) {
        this.showToast(
          "Open the same page before inserting an image.",
          "error",
        );
        return;
      }
      const target = targetId
        ? p.blocks.find((b) => b.id === targetId)
        : undefined;
      if (targetId && target?.type !== "image")
        throw Error("Image block no longer exists.");
      const caption =
        file.name && file.name !== "image.png"
          ? file.name.replace(/\.[^/.]+$/, "")
          : "";
      if (target?.type === "image") {
        target.src = src;
        if (!target.caption) target.caption = caption;
      } else {
        const b = newBlock("image");
        if (b.type === "image") {
          b.src = src;
          b.caption = caption;
          p.blocks.push(b);
          this.activeBlockId = b.id;
        }
      }
      this.mode = "edit";
      this.savePage(p);
      this.showToast("Image inserted");
    } catch (e) {
      this.showToast("Could not process image: " + errorMessage(e), "error");
    } finally {
      this.imageOperations--;
    }
  }
  pasteImage(file: File) {
    const b = this.activePage?.blocks?.find(
      (b) => b.id === this.activeBlockId && b.type === "image" && !b.src,
    );
    void this.insertImage(file, b?.id);
  }
  async exportJSON() {
    if (!this.ready) return;
    if (this.view === "self-manage") {
      try {
        const payload = {
          format: "vbook-self-manage-v1",
          exportedAt: now(),
          data: this.selfManage,
        };
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(payload, null, 2)], {
            type: "application/json",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "self-manage-" + now().slice(0, 10) + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.showToast("Self Manage JSON exported");
      } catch (e) {
        this.showToast(errorMessage(e), "error");
      }
      return;
    }
    const ns = this.currentNs;
    if (!ns) return;
    try {
      const copy = metadata([ns])[0].treeData;
      const original = new Map(allPages([ns]).map((p) => [p.key, p]));
      for (const p of pages(copy)) {
        const data = original.get(p.key)!;
        p.blocks = await this.storage.pageData(data, true);
        // Export original, portable backup format, without remote storage references.
        const record = p as unknown as Record<string, unknown>;
        delete record.key;
        delete record.rev;
        delete record.images;
        delete record.blockCount;
      }
      const payload = {
        app: "Vengroth DevReview",
        notespaceName: ns.name,
        exportedAt: now(),
        version: 2,
        data: copy,
      };
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download =
        (ns.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "") || "notespace") +
        "_" +
        now().slice(0, 10) +
        ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showToast('Exported "' + ns.name + '" JSON');
    } catch (e) {
      this.showToast(errorMessage(e), "error");
    }
  }
  openSelfManage() {
    if (!this.canEdit) return;
    this.loadRequest?.abort();
    this.richSelection = null;
    this.activeBlockId = null;
    this.view = "self-manage";
    this.mobileOpen = false;
    this.emit();
    void this.pullLatest();
  }
  closeSelfManage() {
    if (!this.canEdit) return;
    this.view = "workspace";
    this.emit();
    void this.loadActivePage();
  }
  private updateSelfManage(next: SelfManageData) {
    if (!this.canEdit) return false;
    // Old Self Manage imports / recovery copies must not erase the vault.
    if (
      next.problemTree === undefined &&
      this.selfManage.problemTree !== undefined
    )
      next = { ...next, problemTree: this.selfManage.problemTree };
    // Older backup formats without Improvement must not erase new notes.
    if (
      next.improvement === undefined &&
      this.selfManage.improvement !== undefined
    )
      next = { ...next, improvement: this.selfManage.improvement };
    // Preserve Life Goals when an older backup omits the optional field.
    if (next.lifeGoals === undefined && this.selfManage.lifeGoals !== undefined)
      next = { ...next, lifeGoals: this.selfManage.lifeGoals };
    if (!isSelfManage(next)) {
      this.showToast(
        "Invalid Self Manage data or storage limit reached.",
        "error",
      );
      return false;
    }
    this.selfManage = next;
    this.saveMetadata();
    return true;
  }
  /** Only ciphertext crosses the persistence boundary. Reject stale edits
   * if a pull or another operation changed the vault during encryption. */
  saveProblemTreeEnvelope(
    next: ProblemTreeEnvelope,
    expected: ProblemTreeEnvelope | undefined,
  ) {
    if (
      !this.canEdit ||
      this.selfManage.problemTree !== expected ||
      !isProblemTreeEnvelope(next)
    )
      return false;
    return this.updateSelfManage({ ...this.selfManage, problemTree: next });
  }
  /** Optimistic local edit: never overwrite newer Improvement data after Pull/Import. */
  saveImprovement(
    next: ImprovementData,
    expected: ImprovementData | undefined,
  ) {
    if (!this.canEdit || this.selfManage.improvement !== expected) return false;
    return this.updateSelfManage({ ...this.selfManage, improvement: next });
  }
  /** Reject edits made against a stale goals snapshot after Pull/Import. */
  saveLifeGoals(next: LifeGoalsData, expected: LifeGoalsData | undefined) {
    if (!this.canEdit || this.selfManage.lifeGoals !== expected) return false;
    return this.updateSelfManage({ ...this.selfManage, lifeGoals: next });
  }
  saveTask(value: Omit<SelfTask, "id">, editId?: string) {
    if (editId && !this.selfManage.tasks.some((t) => t.id === editId)) {
      this.showToast("This task no longer exists.", "error");
      return false;
    }
    const task: SelfTask = {
      ...value,
      title: value.title.trim(),
      id: editId ?? id("task"),
    };
    return this.updateSelfManage({
      ...this.selfManage,
      tasks: editId
        ? this.selfManage.tasks.map((t) => (t.id === editId ? task : t))
        : [...this.selfManage.tasks, task],
    });
  }
  saveTaskGroup(value: Omit<TaskGroup, "id">, editId?: string) {
    if (editId && !this.selfManage.groups.some((g) => g.id === editId)) {
      this.showToast("This group no longer exists.", "error");
      return false;
    }
    const group: TaskGroup = {
      ...value,
      title: value.title.trim(),
      id: editId ?? id("group"),
    };
    return this.updateSelfManage({
      ...this.selfManage,
      groups: editId
        ? this.selfManage.groups.map((g) => (g.id === editId ? group : g))
        : [...this.selfManage.groups, group],
    });
  }
  completeTask(taskId: string) {
    const task = this.selfManage.tasks.find((t) => t.id === taskId);
    if (!task) return;
    this.confirmation(
      "Complete task?",
      'Have you finished "' +
        task.title +
        '"? This task will be removed from your pending tasks.',
      () => {
        if (this.selfManage.tasks.find((t) => t.id === taskId) !== task) {
          this.showToast("Task changed. Please review it again.", "error");
          return;
        }
        if (
          this.updateSelfManage({
            ...this.selfManage,
            tasks: this.selfManage.tasks.filter((t) => t.id !== taskId),
          })
        )
          this.showToast("Task completed and removed");
      },
      "complete-task",
    );
  }
  deleteTaskGroup(groupId: string) {
    const group = this.selfManage.groups.find((g) => g.id === groupId);
    if (!group) return;
    const items = this.selfManage.tasks.filter((t) => t.groupId === groupId);
    this.confirmation(
      "Delete group?",
      'Delete "' +
        group.title +
        '" and its ' +
        items.length +
        " pending " +
        (items.length === 1 ? "task" : "tasks") +
        "? This action cannot be undone.",
      () => {
        const latest = this.selfManage.tasks.filter(
          (t) => t.groupId === groupId,
        );
        if (
          this.selfManage.groups.find((g) => g.id === groupId) !== group ||
          latest.length !== items.length ||
          latest.some((t, i) => t !== items[i])
        ) {
          this.showToast("Group changed. Please review it again.", "error");
          return;
        }
        this.updateSelfManage({
          ...this.selfManage,
          groups: this.selfManage.groups.filter((g) => g.id !== groupId),
          tasks: this.selfManage.tasks.filter((t) => t.groupId !== groupId),
        });
      },
      "delete-group",
    );
  }
  saveRoutine(draft: RoutineDraft, editId?: string) {
    if (!this.canEdit || this.dialog) return false;
    try {
      const routine = changeRoutine(
        this.selfManage.routine ?? EMPTY_ROUTINE,
        dateKey(),
        editId ?? id("routine"),
        draft,
        !!editId,
      );
      return this.updateSelfManage({ ...this.selfManage, routine });
    } catch (e) {
      this.showToast(errorMessage(e), "error");
      return false;
    }
  }
  toggleRoutineDone(key: string, day: string) {
    if (!this.canEdit || this.dialog) return false;
    if (day !== dateKey()) {
      this.showToast(
        "A new day has started. Please review today's schedule.",
        "error",
      );
      return false;
    }
    try {
      const routine = markRoutine(
        this.selfManage.routine ?? EMPTY_ROUTINE,
        day,
        key,
      );
      return this.updateSelfManage({ ...this.selfManage, routine });
    } catch (e) {
      this.showToast(errorMessage(e), "error");
      return false;
    }
  }
  logRoutineTime(
    key: string,
    day: string,
    minutes: number,
    mode: "add" | "set" = "add",
  ) {
    if (!this.canEdit || this.dialog) return false;
    if (day !== dateKey()) {
      this.showToast(
        "A new day has started. Review today's schedule.",
        "error",
      );
      return false;
    }
    if (
      !Number.isInteger(minutes) ||
      minutes < 0 ||
      minutes > 1440 ||
      (mode === "add" && minutes === 0)
    ) {
      this.showToast("Enter a valid duration.", "error");
      return false;
    }
    try {
      const data = this.selfManage.routine ?? EMPTY_ROUTINE;
      const routine =
        mode === "set"
          ? setRoutineProgress(data, day, key, minutes * 60000)
          : addRoutineProgress(data, day, key, minutes * 60000);
      return this.updateSelfManage({ ...this.selfManage, routine });
    } catch (e) {
      this.showToast(errorMessage(e), "error");
      return false;
    }
  }
  deleteRoutine(key: string) {
    const current = this.selfManage.routine;
    if (!current) return;
    const item = activeRoutines(current).find((v) => v.id === key);
    if (!item) return;
    this.confirmation(
      "Delete schedule?",
      'Remove "' +
        item.title +
        "\" from today and future days? Today's progress and completion mark will be removed. Earlier history stays saved.",
      () => {
        if (this.selfManage.routine !== current) {
          this.showToast("Schedule changed. Please review it again.", "error");
          return;
        }
        try {
          const routine = changeRoutine(current, dateKey(), key, null, true);
          if (this.updateSelfManage({ ...this.selfManage, routine }))
            this.showToast("Schedule removed");
        } catch (e) {
          this.showToast(errorMessage(e), "error");
        }
      },
      "delete-routine",
    );
  }
  startFocus(minutes: number, routineId?: string) {
    if (!this.canEdit || this.focusSession) return;
    try {
      const item = routineId
        ? routinesOn(this.selfManage.routine ?? EMPTY_ROUTINE, dateKey()).find(
            (v) => v.id === routineId,
          )
        : undefined;
      if (routineId && !item)
        throw Error("This activity is no longer scheduled today.");
      const session = startSession(minutes);
      this.focusSession = item
        ? { ...session, routineId: item.id, routineTitle: item.title }
        : session;
      this.focusFinished = false;
      this.saveMetadata();
    } catch (e) {
      this.showToast(errorMessage(e), "error");
    }
  }
  pauseFocus() {
    if (
      !this.canEdit ||
      !this.focusSession ||
      this.focusSession.startedAt === null
    )
      return;
    if (remainingMs(this.focusSession) === 0) {
      this.endFocus(true);
      return;
    }
    this.focusSession = pauseSession(this.focusSession);
    this.saveMetadata();
  }
  resumeFocus() {
    if (
      !this.canEdit ||
      !this.focusSession ||
      this.focusSession.startedAt !== null
    )
      return;
    this.focusSession = { ...this.focusSession, startedAt: Date.now() };
    this.saveMetadata();
  }
  endFocus(completed = false) {
    if (!this.canEdit || !this.focusSession) return;
    const session = this.focusSession;
    const endedAt = Date.now();
    completed = completed || remainingMs(session, endedAt) === 0;
    // Settle elapsed time exactly once, including any paused portions.
    const settled = pauseSession(session, endedAt);
    let next = finishSession(this.selfManage, settled, endedAt);
    if (session.routineId) {
      const data = this.selfManage.routine;
      if (data) {
        const routine = creditRoutineFocus(
          data,
          session.routineId,
          settled.earnedMs,
        );
        if (routine !== data) next = { ...next, routine };
      }
    }
    if (!isSelfManage(next)) {
      this.showToast("Study totals could not be saved.", "error");
      return;
    }
    // Persist the totals and clear the timer in the SAME metadata transaction.
    this.selfManage = next;
    this.focusSession = null;
    this.focusFinished = completed;
    this.saveMetadata();
    this.showToast(
      completed ? "Focus complete! Time for a break." : "Focus time saved.",
    );
    if (completed) notifyFocusCompleted(session);
  }
  tickFocus() {
    if (
      this.canEdit &&
      this.focusSession &&
      remainingMs(this.focusSession) === 0
    )
      this.endFocus(true);
  }
  dismissFocusNotice() {
    this.focusFinished = false;
    this.emit();
  }
  async restoreSelfManageRecovery(backupId: string) {
    if (!this.canEdit) return;
    try {
      const backup = readRecoveryBackup(
        await this.storage.readLocalRecoveryBackup(backupId),
      );
      if (!this.canEdit || !backup?.selfManage) return;
      this.confirmation(
        "Restore Self Manage?",
        "Replace Self Manage data with this backup? The encrypted Problem Tree is also restored if present; an older backup without it preserves the current one. Improvement and My Quotes and Life Goals are replaced only if their respective fields are present in the backup. Notes and active timer stay unchanged.",
        () => {
          if (this.updateSelfManage(structuredClone(backup.selfManage!))) {
            this.openSelfManage();
            this.showToast("Self Manage restored");
          }
        },
      );
    } catch (e) {
      this.showToast(errorMessage(e), "error");
    }
  }
  private reportPullConflict(revision: string, message: string) {
    this.pullNotice = message;
    if (this.lastConflictRevision !== revision) {
      this.lastConflictRevision = revision;
      this.showToast(message, "error");
    } else this.emit();
  }

  /** Fetch only the deployed index first; pull page bodies lazily after safe adoption. */
  async pullLatest(): Promise<boolean> {
    if (
      !this.started ||
      !this.canEdit ||
      this.checkingRemote ||
      this.view === "github-sync" ||
      this.blockDragging ||
      this.treeDragging ||
      this.editingTitleId ||
      this.dialog ||
      this.imageOperations
    )
      return false;
    this.checkingRemote = true;
    try {
      const remote = await publishedIndex();
      if (
        !remote ||
        !this.started ||
        !this.canEdit ||
        String(this.view) === "github-sync" ||
        this.blockDragging ||
        this.treeDragging ||
        this.editingTitleId ||
        this.dialog ||
        this.imageOperations
      )
        return false;
      const generation = remote.generation ?? 0;

      // Legacy V4 can establish a baseline only when its saved revision still matches.
      // Compare against remote, not against potentially edited local metadata.
      if (remote.revision === this.baseRevision) {
        if (this.baseFingerprint === null || this.baseGeneration === null) {
          this.pulling = true;
          this.emit();
          this.baseFingerprint = await fingerprint(
            remote.notespaces,
            remote.selfManage,
          );
          this.baseGeneration = generation;
          this.saveMetadata();
          await this.storage.flush();
        }
        this.pullNotice = "";
        this.lastConflictRevision = null;
        return false;
      }

      // A deployment can briefly serve an older index after a successful push.
      if (this.baseGeneration !== null && generation < this.baseGeneration)
        return false;
      if (
        this.baseFingerprint === null ||
        this.baseGeneration === null ||
        generation <= this.baseGeneration
      ) {
        this.reportPullConflict(
          remote.revision,
          "New index detected. Open GitHub Sync and tap Pull Latest to update safely.",
        );
        return false;
      }

      this.pulling = true;
      this.emit(); // block editing during the short local transaction, not during the network request
      await this.storage.flush();
      if (
        this.captureFailure ||
        this.storageStatus === "Save failed" ||
        this.storage.drafts.size > 0 ||
        (await fingerprint(this.notespaces, this.selfManage)) !==
          this.baseFingerprint
      ) {
        this.reportPullConflict(
          remote.revision,
          "GitHub has newer notes. Tap Pull Latest in GitHub Sync; local changes will be backed up automatically.",
        );
        return false;
      }
      const { meta, live, invalidate } = await preparePull(
        remote,
        this.notespaces,
        this.activeNotespaceId,
      );
      this.loadRequest?.abort();
      meta.focusSession = this.focusSession;
      await this.storage.adoptRemote(meta, live, invalidate);
      if (!this.started) return false;
      this.restore(meta);
      this.activeBlockId = null;
      this.pullNotice = "";
      this.lastConflictRevision = null;
      this.pulling = false;
      this.showToast("Updated from GitHub");
      await this.loadActivePage();
      return true;
    } catch (e) {
      // Offline or a failed refresh must never discard the saved local workspace.
      if (this.pulling)
        this.showToast("Pull failed: " + errorMessage(e), "error");
      return false;
    } finally {
      if (!this.pullRecovery) this.pulling = false;
      this.checkingRemote = false;
      this.emit();
    }
  }

  private clearPullRecovery() {
    this.recoveryAbort?.abort();
    this.recoveryAbort = undefined;
    this.pullRecovery = null;
    this.pulling = false;
  }

  private async recoveryIndex(parent?: AbortSignal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (parent?.aborted) abort();
    else parent?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 25000);
    try {
      const remote = await publishedIndex(controller.signal);
      if (!remote)
        throw Error(
          "No published GitHub JSON found. Sync on your main device and wait for Vercel Ready.",
        );
      assertNotOlder(remote, this.baseGeneration);
      return remote;
    } finally {
      clearTimeout(timer);
      parent?.removeEventListener("abort", abort);
    }
  }

  /** One tap: protect unverified/unsynced local data automatically, then pull. */
  async prepareManualPull() {
    if (
      !this.started ||
      !this.canEdit ||
      this.dialog ||
      this.blockDragging ||
      this.treeDragging ||
      this.editingTitleId ||
      this.imageOperations
    )
      return;
    this.pulling = true;
    this.pullRecoveryError = "";
    this.pullRecovery = { phase: "checking" };
    const controller = new AbortController();
    this.recoveryAbort = controller;
    const active = () =>
      this.started &&
      this.recoveryAbort === controller &&
      !controller.signal.aborted;
    this.loadRequest?.abort();
    this.emit();
    let committed = false;
    try {
      // If an automatic check is already in flight, let it exit before replacing.
      const deadline = Date.now() + 25000;
      while (this.checkingRemote && active()) {
        if (Date.now() >= deadline)
          throw Error("GitHub check timed out. Please retry.");
        await new Promise<void>((resolve) => setTimeout(resolve, 50));
      }
      if (!active()) return;
      await this.storage.flush();
      if (!active()) return;
      if (this.captureFailure || this.storageStatus === "Save failed")
        throw Error("Local saving failed. Your notes were not replaced.");
      const remote = await this.recoveryIndex(controller.signal);
      if (!active()) return;
      const localHash = await fingerprint(this.notespaces, this.selfManage);
      const remoteHash = await fingerprint(
        remote.notespaces,
        remote.selfManage,
      );
      if (!active()) return;
      // Clean, verified local metadata needs no duplicate backup. Unknown
      // revisions, pending page edits, and metadata edits MUST be protected.
      const clean =
        this.storage.drafts.size === 0 &&
        (localHash === remoteHash ||
          (this.baseRevision !== null &&
            this.baseGeneration !== null &&
            this.baseFingerprint !== null &&
            localHash === this.baseFingerprint));
      let backup: RecoveryBackup | undefined;
      if (!clean) {
        this.pullRecovery = { phase: "preparing" };
        this.emit();
        backup = await buildRecoveryBackup(
          this.storage,
          this.notespaces,
          this.baseRevision,
          controller.signal,
          this.selfManage,
        );
        if (!active()) return;
      }
      // Re-check after a potentially lengthy backup. Don't install a stale target.
      const latest = await this.recoveryIndex(controller.signal);
      if (!active()) return;
      if (
        latest.revision !== remote.revision ||
        (latest.generation ?? 0) !== (remote.generation ?? 0)
      )
        throw Error(
          "GitHub data changed during pull. Please tap Pull Latest again.",
        );
      const { meta, live } = await preparePull(
        latest,
        this.notespaces,
        this.activeNotespaceId,
      );
      if (!active()) return;
      this.pullRecovery = { phase: "replacing" };
      this.emit();
      // The backup and replacement commit together, or neither commits.
      // Invalidate every page so a manual pull reads the freshly deployed version.
      meta.focusSession = this.focusSession;
      await this.storage.adoptRemote(
        meta,
        live,
        new Set(live),
        !!backup,
        backup,
      );
      committed = true;
      if (!this.started) return;
      this.restore(meta);
      this.activeBlockId = null;
      this.search = "";
      this.pullNotice = "";
      this.lastConflictRevision = null;
      this.syncError = "";
      this.view = this.returnView;
      this.mobileOpen = false;
      if (backup) {
        void this.refreshLocalRecoveryBackups();
        this.showToast(
          "Updated from GitHub. Previous notes saved in local recovery backup.",
        );
      } else this.showToast("Updated from GitHub");
    } catch (e) {
      if (active())
        this.pullRecoveryError =
          (committed
            ? "Replacement saved. Reload the page. "
            : "Pull cancelled; local data is unchanged. ") + errorMessage(e);
    } finally {
      if (this.recoveryAbort === controller) {
        this.clearPullRecovery();
        this.emit();
        if (committed && this.started) void this.loadActivePage();
      }
    }
  }

  cancelManualPull() {
    if (!this.pullRecovery || this.pullRecovery.phase === "replacing") return;
    this.clearPullRecovery();
    this.emit();
  }

  async refreshLocalRecoveryBackups() {
    if (!this.started) return;
    try {
      const entries = await this.storage.listLocalRecoveryBackups();
      if (!this.started) return;
      this.localRecoveryBackups = entries;
      this.emit();
    } catch {
      // A backup list failure must not modify notes or block normal startup.
    }
  }

  async restoreLocalRecovery(id: string) {
    if (!this.canEdit) return;
    try {
      const saved = readRecoveryBackup(
        await this.storage.readLocalRecoveryBackup(id),
      );
      if (!this.canEdit) return;
      if (!saved) throw Error("Recovery backup not found.");
      this.confirmation(
        "Restore local recovery backup?",
        "Create " +
          saved.notespaces.length +
          " new recovered Notespaces. Current notes remain unchanged." +
          (saved.unavailable.length
            ? " Previously unavailable published files are marked in the recovered notes."
            : ""),
        () => this.importRecovery(saved),
      );
    } catch (e) {
      this.showToast(errorMessage(e), "error");
    }
  }

  requestDeleteLocalRecovery(id: string) {
    if (!this.canEdit) return;
    this.confirmation(
      "Delete local recovery backup?",
      "Permanently remove this recovery copy from this browser? Current notes and GitHub data are unchanged.",
      () => void this.deleteLocalRecovery(id),
    );
  }

  private async deleteLocalRecovery(id: string) {
    if (!this.canEdit) return;
    this.pulling = true;
    this.emit();
    try {
      await this.storage.deleteLocalRecoveryBackup(id);
      await this.refreshLocalRecoveryBackups();
      this.showToast("Local recovery backup deleted");
    } catch (e) {
      this.showToast(
        "Could not delete recovery backup: " + errorMessage(e),
        "error",
      );
    } finally {
      this.pulling = false;
      this.emit();
    }
  }

  async sync(password: string) {
    if (!this.canEdit) return;
    if (this.captureFailure) {
      this.syncError =
        "Local data could not be captured. Export a backup before reloading: " +
        this.captureFailure;
      this.emit();
      return;
    }
    if (!password) {
      this.syncError = "Admin password is required.";
      this.emit();
      return;
    }
    if (this.imageOperations) {
      this.showToast("Wait for image processing before syncing.", "error");
      return;
    }
    this.syncing = true;
    this.syncError = "";
    this.syncSteps = initialSteps();
    this.emit();
    let published = false;
    const progress = (
      i: number,
      status: SyncStep["status"],
      detail: string,
    ) => {
      Object.assign(this.syncSteps[i], { status, detail });
      this.emit();
    };
    try {
      // Capture all metadata changes and flush pending pages before staging.
      this.saveMetadata();
      await this.storage.flush();
      if (this.captureFailure || this.storageStatus === "Save failed")
        throw Error("Local save failed. Export backup first.");
      const { index, changed, result } = await publishWorkspace({
        notespaces: this.notespaces,
        selfManage: this.selfManage,
        activeNotespaceId: this.activeNotespaceId,
        baseRevision: this.baseRevision,
        dirtyKeys: new Set(this.storage.drafts),
        readPage: (p) => this.storage.pageData(p),
        password,
        progress,
      });
      published = true;
      for (const p of allPages(this.notespaces))
        if (changed.has(p.key)) Object.assign(p, changed.get(p.key));
      this.baseRevision = index.revision;
      this.baseGeneration = index.generation ?? 0;
      this.baseFingerprint = await fingerprint(
        index.notespaces,
        index.selfManage,
      );
      this.pullNotice = "";
      this.lastConflictRevision = null;
      this.saveMetadata();
      for (const p of allPages(this.notespaces))
        if (changed.has(p.key)) await this.storage.markClean(p);
      await this.storage.flush();
      this.lastSyncedAt = new Date().toLocaleString();
      try {
        localStorage.setItem(
          "vengroth_devreview_github_sync_v1",
          JSON.stringify({
            lastSyncedAt: this.lastSyncedAt,
            lastCommitSha: result.commitSha,
          }),
        );
      } catch {}
      progress(
        3,
        "done",
        "Committed; " +
          result.deletedPages +
          " page files and " +
          result.deletedImages +
          " image files removed.",
      );
      this.showToast("GitHub sync complete");
    } catch (e) {
      this.syncError =
        (published
          ? "GitHub commit published, but local save failed. Export a backup before reloading: "
          : "") + errorMessage(e);
      const step = this.syncSteps.find((s) => s.status === "active");
      if (step) {
        step.status = "fail";
        step.detail = this.syncError;
      }
      this.showToast(this.syncError, "error");
    } finally {
      this.syncing = false;
      this.emit();
    }
  }
}
