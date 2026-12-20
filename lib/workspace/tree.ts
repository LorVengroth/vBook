import { isSelfManage } from "./self-manage-schema.cjs";
import type {
  Block,
  BlockKind,
  FolderNode,
  Notespace,
  PageNode,
  WorkspaceNode,
} from "@/types/workspace";
import { DEFAULT_SEED_DATA } from "./seed";
import { blankTable, normalizeTableRows } from "./table";
export const FORMAT = "vbook-workspace-v3" as const;
export const DEFAULT_NOTESPACE_ID = "ns-my-review";
export const LEGACY_KEY = "vengroth_devreview_notespaces_v1";
export const SHA_RE = /^[a-f0-9]{40}$/;
export const KEY_RE = /^[a-f0-9]{32}$/;
export const IMAGE_RE =
  /^\/data\/images\/([a-f0-9]{40})\.(webp|jpg|png|gif|bmp|avif|ico)$/;
export function key() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
export function id(prefix = "node") {
  return prefix + "_" + key();
}
export function now() {
  return new Date().toISOString();
}
export function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
export function* pages(nodes: WorkspaceNode[]): Generator<PageNode> {
  for (const n of nodes)
    if (n.type === "page") yield n;
    else yield* pages(n.children);
}
export function allPages(spaces: Notespace[]) {
  return spaces.flatMap((n) => Array.from(pages(n.treeData)));
}
export function findNode(
  nodes: WorkspaceNode[],
  target: string | null,
): WorkspaceNode | undefined {
  if (!target) return undefined;
  for (const n of nodes) {
    if (n.id === target) return n;
    if (n.type === "folder") {
      const found = findNode(n.children, target);
      if (found) return found;
    }
  }
}
export function nodePath(
  nodes: WorkspaceNode[],
  target: string | null,
): WorkspaceNode[] {
  if (!target) return [];
  for (const n of nodes) {
    if (n.id === target) return [n];
    if (n.type === "folder") {
      const p = nodePath(n.children, target);
      if (p.length) return [n, ...p];
    }
  }
  return [];
}
export function deleteNode(nodes: WorkspaceNode[], target: string): boolean {
  const i = nodes.findIndex((n) => n.id === target);
  if (i !== -1) {
    nodes.splice(i, 1);
    return true;
  }
  return nodes.some(
    (n) => n.type === "folder" && deleteNode(n.children, target),
  );
}
export function firstNode(nodes: WorkspaceNode[]): string | null {
  return (
    nodes.find((n) => n.type === "page")?.id ||
    Array.from(pages(nodes))[0]?.id ||
    nodes[0]?.id ||
    null
  );
}
export function countNodes(nodes: WorkspaceNode[]): {
  folders: number;
  pages: number;
} {
  let folders = 0,
    leaves = 0;
  for (const n of nodes) {
    if (n.type === "folder") {
      folders++;
      const c = countNodes(n.children);
      folders += c.folders;
      leaves += c.pages;
    } else leaves++;
  }
  return { folders, pages: leaves };
}
export function matches(n: WorkspaceNode, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (n.title.toLowerCase().includes(q)) return true;
  return n.type === "folder"
    ? n.children.some((c) => matches(c, q))
    : n.subtitle.toLowerCase().includes(q) ||
        !!n.blocks?.some((b) =>
          [
            b.type === "text"
              ? b.content
              : b.type === "code"
                ? [b.code, b.filename, b.note || ""].join(" ")
                : b.type === "table"
                  ? [b.title || "", ...b.rows.flat()].join(" ")
                  : b.caption,
          ].some((t) => t.toLowerCase().includes(q)),
        );
}
const str = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;
function color(v: unknown, fallback: string) {
  return typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
}
function font(v: unknown, fallback: string) {
  return typeof v === "string" && /^\d{1,2}px$/.test(v) ? v : fallback;
}
export function newBlock(type: BlockKind): Block {
  if (type === "table")
    return { id: id("blk"), type, title: "", rows: blankTable(), header: true };
  if (type === "text")
    return {
      id: id("blk"),
      type,
      content: "",
      fontSize: "16px",
      color: "#e2e8f0",
    };
  if (type === "command")
    return {
      id: id("blk"),
      type: "code",
      filename: "Command",
      language: "command",
      code: "",
    };
  if (type === "code")
    return {
      id: id("blk"),
      type,
      filename: "Example.java",
      language: "java",
      code: "// Write or paste code here\n",
    };
  return {
    id: id("blk"),
    type,
    src: "",
    width: "100%",
    align: "center",
    caption: "",
    captionColor: "#94a3b8",
    captionSize: "13px",
  };
}
export function normalizeBlock(value: unknown, fresh = false): Block {
  const b = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const bid = fresh ? id("blk") : str(b.id, id("blk"));
  if (b.type === "table")
    return {
      id: bid,
      type: "table",
      ...(typeof b.title === "string" ? { title: b.title } : {}),
      rows: normalizeTableRows(b.rows),
      header: b.header !== false,
    };
  if (b.type === "code")
    return {
      id: bid,
      type: "code",
      filename: str(b.filename, "Snippet.java"),
      language: str(b.language, "java"),
      code: str(b.code),
      ...(b.language === "command" && typeof b.note === "string"
        ? { note: b.note }
        : {}),
    };
  if (b.type === "image") {
    const src = str(b.src);
    return {
      id: bid,
      type: "image",
      src:
        /^data:image\/(webp|jpeg|png|gif|bmp|avif|x-icon|vnd\.microsoft\.icon);base64,/i.test(
          src,
        ) || IMAGE_RE.test(src)
          ? src
          : "",
      width: ["40%", "70%", "100%"].includes(str(b.width))
        ? str(b.width)
        : "100%",
      align: b.align === "left" || b.align === "right" ? b.align : "center",
      caption: str(b.caption),
      captionColor: color(b.captionColor, "#94a3b8"),
      captionSize: font(b.captionSize, "13px"),
    };
  }
  return {
    id: bid,
    type: "text",
    content: str(b.content),
    fontSize: font(b.fontSize, "16px"),
    color: color(b.color, "#e2e8f0"),
  };
}
export function newNode(type: "folder", title: string): FolderNode;
export function newNode(type: "page", title: string): PageNode;
export function newNode(type: "folder" | "page", title: string): WorkspaceNode;
export function newNode(type: "folder" | "page", title: string): WorkspaceNode {
  if (type === "folder")
    return { id: id("fld"), type, title, expanded: true, children: [] };
  return {
    id: id("pg"),
    key: key(),
    type,
    title,
    titleColor: "#818cf8",
    subtitle: "",
    updatedAt: "Today",
    blockCount: 1,
    blocks: [newBlock("text")],
  };
}
/** Legacy JSON import: assigns fresh IDs/keys and never trusts arbitrary remote paths. */
export function normalizeTree(input: unknown, fresh = false): WorkspaceNode[] {
  if (!Array.isArray(input)) return [];
  return input.map((raw) => {
    const n = (raw && typeof raw === "object" ? raw : {}) as Record<
      string,
      unknown
    >;
    if (
      n.type === "folder" ||
      (n.type !== "page" && Array.isArray(n.children) && n.children.length)
    )
      return {
        id: fresh ? id("fld") : str(n.id, id("fld")),
        type: "folder",
        title: str(n.title, "Untitled Folder"),
        expanded: !!n.expanded,
        children: normalizeTree(n.children, fresh),
      };
    const blocks = Array.isArray(n.blocks)
      ? n.blocks.map((b) => normalizeBlock(b, fresh))
      : [];
    return {
      id: fresh ? id("pg") : str(n.id, id("pg")),
      key: key(),
      type: "page",
      title: str(n.title, "Untitled Page"),
      titleColor: color(n.titleColor, "#818cf8"),
      subtitle: str(n.subtitle),
      updatedAt: str(n.updatedAt, "Today"),
      blockCount: blocks.length,
      blocks,
    };
  });
}
export function seedNotespace(): Notespace {
  return {
    id: DEFAULT_NOTESPACE_ID,
    name: "My Review",
    isDefault: true,
    treeData: normalizeTree(DEFAULT_SEED_DATA),
    activeNodeId: null,
    updatedAt: now(),
  };
}
export function newNotespace(name: string): Notespace {
  const f = newNode("folder", "General Notes"),
    p = newNode("page", "Overview");
  p.subtitle = "Notespace: " + name;
  p.blocks = [
    {
      ...newBlock("text"),
      type: "text",
      fontSize: "16px",
      color: "#e2e8f0",
      content:
        "Welcome to <b>" +
        escapeHtml(name) +
        "</b>. Add folders and lesson pages, paste screenshots with <code>Ctrl+V</code>, or import a JSON backup.",
    },
  ];
  f.children.push(p);
  return {
    id: id("ns"),
    name,
    isDefault: false,
    treeData: [f],
    activeNodeId: p.id,
    updatedAt: now(),
  };
}
export function metadata(spaces: Notespace[]): Notespace[] {
  function strip(nodes: WorkspaceNode[]): WorkspaceNode[] {
    return nodes.map((n) => {
      if (n.type === "folder") return { ...n, children: strip(n.children) };
      const { blocks, ...meta } = n;
      return { ...meta, images: meta.images?.slice() };
    });
  }
  return spaces.map((n) => ({ ...n, treeData: strip(n.treeData) }));
}
export function validateIndex(
  value: unknown,
): import("@/types/workspace").WorkspaceIndex {
  const idx = value as import("@/types/workspace").WorkspaceIndex;
  if (
    idx?.format !== FORMAT ||
    !KEY_RE.test(idx.revision || "") ||
    (idx.generation !== undefined &&
      (!Number.isSafeInteger(idx.generation) || idx.generation < 1)) ||
    !Array.isArray(idx.notespaces) ||
    !idx.notespaces.length
  )
    throw Error(
      "Existing index is not a compatible vBook v3 index. Back it up before migrating.",
    );
  if (idx.selfManage !== undefined && !isSelfManage(idx.selfManage))
    throw Error("Invalid Self Manage JSON.");
  const keys = new Set<string>(),
    names = new Set<string>();
  for (const ns of idx.notespaces) {
    if (
      !Array.isArray(ns.treeData) ||
      typeof ns.id !== "string" ||
      typeof ns.name !== "string" ||
      names.has(ns.id)
    )
      throw Error("Invalid Notespace index.");
    names.add(ns.id);
    for (const p of pages(ns.treeData)) {
      if (
        !KEY_RE.test(p.key || "") ||
        !SHA_RE.test(p.rev || "") ||
        keys.has(p.key) ||
        !Array.isArray(p.images) ||
        p.images.some((img) => !IMAGE_RE.test(img))
      )
        throw Error("Invalid page/image reference in index.");
      keys.add(p.key);
    }
  }
  if (!names.has(idx.activeNotespaceId))
    throw Error("Invalid active Notespace.");
  return idx;
}
