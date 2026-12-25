export type NodeKind = "folder" | "page";
// Insert kind. Commands use the existing code storage format for compatibility.
export type BlockKind = "text" | "code" | "image" | "command" | "table";
export type EditorMode = "edit" | "preview";
export interface TextBlock {
  id: string;
  type: "text";
  content: string;
  fontSize: string;
  color: string;
}
export interface CodeBlock {
  id: string;
  type: "code";
  filename: string;
  language: string;
  code: string;
  /** Optional plain-text description for Command Blocks. */
  note?: string;
}
export interface ImageBlock {
  id: string;
  type: "image";
  src: string;
  width: string;
  align: "left" | "center" | "right";
  caption: string;
  captionColor: string;
  captionSize: string;
}
export interface TableBlock {
  id: string;
  type: "table";
  /** Optional plain-text question or title in the table top bar. */
  title?: string;
  /** Rectangular matrix of plain-text cells, including the optional header row. */
  rows: string[][];
  header: boolean;
}
export type Block = TextBlock | CodeBlock | ImageBlock | TableBlock;
export interface FolderNode {
  id: string;
  type: "folder";
  title: string;
  expanded: boolean;
  children: WorkspaceNode[];
}
export interface PageNode {
  id: string;
  type: "page";
  title: string;
  titleColor: string;
  subtitle: string;
  updatedAt: string;
  /** Stable storage key; rev is the content-addressed Git blob SHA. */
  key: string;
  rev?: string;
  images?: string[];
  blockCount: number;
  blocks?: Block[];
}
export type WorkspaceNode = FolderNode | PageNode;
export interface Notespace {
  id: string;
  name: string;
  isDefault: boolean;
  treeData: WorkspaceNode[];
  activeNodeId: string | null;
  updatedAt: string;
}
export interface WorkspaceIndex {
  selfManage?: SelfManageData;
  format: "vbook-workspace-v3";
  revision: string;
  /** Monotonic revision number; absent in older V4 indexes. */
  generation?: number;
  activeNotespaceId: string;
  notespaces: Notespace[];
}
export interface LocalMeta {
  selfManage?: SelfManageData;
  focusSession?: FocusSession | null;
  format: "vbook-workspace-v3";
  notespaces: Notespace[];
  activeNotespaceId: string;
  baseRevision: string | null;
  baseGeneration?: number | null;
  baseFingerprint?: string | null;
  sequence?: number;
}
export type StoredBlock =
  Block | (Omit<ImageBlock, "src"> & { localImage: string });
export interface StoredPage {
  key: string;
  dirty: 0 | 1;
  blocks: StoredBlock[];
}
export interface PageSnapshot {
  record: StoredPage;
  images: Map<string, Blob>;
}
export interface SyncStep {
  id: string;
  label: string;
  status: "idle" | "active" | "done" | "fail";
  detail: string;
}
export type Dialog =
  | {
      kind: "node";
      parentId: string | null;
      nodeType: NodeKind;
      renameId?: string;
      name: string;
    }
  | {
      kind: "notespace";
      action: "create" | "rename" | "import";
      name: string;
      imported?: unknown[];
    }
  | {
      kind: "confirm";
      title: string;
      description: string;
      confirm: () => void;
      selfManageAction?: "complete-task" | "delete-group" | "delete-routine";
    };

// Global Self Manage data is part of the revisioned workspace JSON.
export interface TaskGroup {
  id: string;
  title: string;
  deadline: string;
}
export interface SelfTask {
  id: string;
  title: string;
  // Tasks in a group inherit that group's single shared deadline.
  groupId: string | null;
  deadline: string | null;
}
export type RoutineKind = "weekdays" | "weekend" | "specific";
export type RoutineCategory =
  "study" | "project" | "class" | "personal" | "break";
// Legacy fixed-time routines keep exactly the same JSON shape.
// Flexible routines have only durationMinutes, never a fake start/end time.
export type RoutineTiming =
  | { start: number; end: number; durationMinutes?: never }
  | { durationMinutes: number; start?: never; end?: never };
export type RoutineDraft = {
  title: string;
  kind: RoutineKind;
  days: number[];
  category: RoutineCategory;
  note: string;
} & RoutineTiming;
export type RoutineVersion = RoutineDraft & {
  id: string;
  from: string;
  until: string | null;
};
export interface RoutineData {
  versions: RoutineVersion[];
  done: Record<string, string[]>;
  /** Saved manual and linked focus time, in exact milliseconds per date/activity. */
  progressMs?: Record<string, Record<string, number>>;
}
/** Encrypted-only payload. Plaintext is never part of Workspace JSON. */
export interface ProblemTreeEnvelope {
  version: 1;
  algorithm: "AES-GCM";
  iv: string;
  ciphertext: string;
}
export type ImprovementCategory =
  | "personal"
  | "learning"
  | "career"
  | "health"
  | "finance"
  | "family"
  | "other";
export type ImprovementPeriod =
  | { kind: "year"; year: number }
  | { kind: "month"; year: number; month: number }
  | { kind: "custom"; start: string; end: string };
export interface ImprovementNote {
  id: string;
  title: string;
  description: string;
  category: ImprovementCategory;
  period: ImprovementPeriod;
}
export interface PersonalQuote {
  id: string;
  text: string;
}
export interface ImprovementData {
  notes: ImprovementNote[];
  quotes: PersonalQuote[];
}
export type GoalHorizon = "short" | "mid" | "long";
export type GoalCategory =
  | "education"
  | "career"
  | "personal"
  | "health"
  | "finance"
  | "family"
  | "other";
/** No fabricated day for a year/month-only target. */
export type GoalTarget =
  | { kind: "year"; year: number }
  | { kind: "month"; year: number; month: number }
  | { kind: "date"; date: string }
  | null;
export interface LifeGoal {
  id: string;
  title: string;
  description: string;
  horizon: GoalHorizon;
  category: GoalCategory;
  target: GoalTarget;
}
export interface LifeGoalsData {
  goals: LifeGoal[];
}
export interface SelfManageData {
  version: 1;
  groups: TaskGroup[];
  tasks: SelfTask[];
  dailyMs: Record<string, number>;
  routine?: RoutineData;
  problemTree?: ProblemTreeEnvelope;
  /** Optional plain-text reflections and quotes. Not part of the encrypted vault. */
  improvement?: ImprovementData;
  /** Optional plain-text Life Goals; not part of the encrypted vault. */
  lifeGoals?: LifeGoalsData;
}
// Device-local only, saved atomically with daily totals. Never published.
export interface FocusSession {
  durationMs: number;
  remainingMs: number;
  startedAt: number | null;
  earnedMs: Record<string, number>;
  /** Optional device-local binding; omitted for Free Focus and old sessions. */
  routineId?: string;
  routineTitle?: string;
}
