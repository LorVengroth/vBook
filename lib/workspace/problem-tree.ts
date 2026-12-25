import type { ProblemTreeEnvelope } from "@/types/workspace";
import { isProblemTreeEnvelope } from "./self-manage-schema.cjs";

export const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export const PROBLEM_STATUSES = ["open", "in-progress", "resolved"] as const;
export type Priority = (typeof PRIORITIES)[number];
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];
export type CategoryNode = {
  id: string;
  parentId: null;
  kind: "category";
  title: string;
};
export type ProblemNode = {
  id: string;
  parentId: string;
  kind: "problem";
  title: string;
  priority: Priority;
  status: ProblemStatus;
  notes: string;
  solution: string;
};
export type ProblemTreeNode = CategoryNode | ProblemNode;
export type ProblemTreeData = { version: 1; nodes: ProblemTreeNode[] };
export const MAX_NODES = 500;
export const MAX_DEPTH = 24;
const MAX_PLAINTEXT = 700000;
const AAD = new TextEncoder().encode("vbook-problem-tree:v1");
export const emptyProblemTree = (): ProblemTreeData => ({
  version: 1,
  nodes: [],
});
const isText = (x: unknown, limit: number): x is string =>
  typeof x === "string" && x.length <= limit;
export const labelFor = (x: string) =>
  x === "in-progress" ? "In progress" : x.charAt(0).toUpperCase() + x.slice(1);
function hasKeys(value: unknown, keys: string[]) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === [...keys].sort().join(",")
  );
}
/** Validate decrypted JSON, including depth, cycles, parent references and duplicate IDs. */
export function validTree(value: unknown): value is ProblemTreeData {
  if (!hasKeys(value, ["version", "nodes"])) return false;
  const tree = value as ProblemTreeData;
  if (
    tree.version !== 1 ||
    !Array.isArray(tree.nodes) ||
    tree.nodes.length > MAX_NODES
  )
    return false;
  const byId = new Map<string, ProblemTreeNode>();
  for (const n of tree.nodes) {
    if (
      !n ||
      typeof n.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(n.id) ||
      byId.has(n.id) ||
      !isText(n.title, 120) ||
      !n.title.trim()
    )
      return false;
    if (n.kind === "category") {
      if (
        !hasKeys(n, ["id", "parentId", "kind", "title"]) ||
        n.parentId !== null
      )
        return false;
    } else if (n.kind === "problem") {
      if (
        !hasKeys(n, [
          "id",
          "parentId",
          "kind",
          "title",
          "priority",
          "status",
          "notes",
          "solution",
        ]) ||
        typeof n.parentId !== "string" ||
        !PRIORITIES.includes(n.priority) ||
        !PROBLEM_STATUSES.includes(n.status) ||
        !isText(n.notes, 4000) ||
        !isText(n.solution, 4000)
      )
        return false;
    } else return false;
    byId.set(n.id, n);
  }
  for (const n of tree.nodes) {
    const visited = new Set<string>();
    let cur: ProblemTreeNode = n;
    while (cur.kind === "problem") {
      if (visited.has(cur.id) || visited.size >= MAX_DEPTH) return false;
      visited.add(cur.id);
      const parent = byId.get(cur.parentId);
      if (!parent) return false;
      cur = parent;
    }
  }
  return true;
}
export const categoryOf = (
  node: ProblemTreeNode,
  byId: Map<string, ProblemTreeNode>,
) => {
  let n: ProblemTreeNode | undefined = node;
  while (n?.kind === "problem") n = byId.get(n.parentId);
  return n?.id || "";
};
export function pathTo(
  node: ProblemTreeNode,
  byId: Map<string, ProblemTreeNode>,
) {
  const path: string[] = [];
  let n: ProblemTreeNode | undefined = node;
  while (n) {
    path.unshift(n.title);
    n = n.parentId ? byId.get(n.parentId) : undefined;
  }
  return path.join(" / ");
}
export function branchIds(tree: ProblemTreeData, id: string) {
  const result = new Set([id]);
  const children = new Map<string, string[]>();
  for (const n of tree.nodes)
    if (n.parentId) {
      const row = children.get(n.parentId) || [];
      row.push(n.id);
      children.set(n.parentId, row);
    }
  const queue = [id];
  for (let i = 0; i < queue.length; i++)
    for (const child of children.get(queue[i]) || [])
      if (!result.has(child)) {
        result.add(child);
        queue.push(child);
      }
  return result;
}
function b64(bytes: Uint8Array) {
  // Chunk to avoid exceeding JS's argument-count limit.
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x4000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  return btoa(binary);
}
function from64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
/** HTTPS only. The server authenticates against the existing ADMIN_PASSWORD.
 * The key is imported as non-extractable and kept only in the unlocked UI. */
export async function unlockProblemTree(
  password: string,
  signal?: AbortSignal,
) {
  if (!globalThis.crypto?.subtle)
    throw Error("Use HTTPS to unlock Problem Tree.");
  const response = await fetch("/api/github-sync", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "problem-tree-key", password }),
    signal,
  });
  const reply = await response.json().catch(() => null);
  if (!response.ok || !reply?.ok)
    throw Error(reply?.error || "Unlock failed. Check your connection.");
  if (typeof reply.key !== "string")
    throw Error("Unlock response is invalid. Update the server.");
  const bytes = from64(reply.key);
  reply.key = "";
  try {
    if (bytes.byteLength !== 32) throw Error("Invalid encryption key.");
    return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  } finally {
    bytes.fill(0);
  }
}
export async function encryptProblemTree(
  tree: ProblemTreeData,
  key: CryptoKey,
): Promise<ProblemTreeEnvelope> {
  if (!validTree(tree))
    throw Error("Invalid tree, too many nodes, or maximum depth reached.");
  const plain = new TextEncoder().encode(JSON.stringify(tree));
  try {
    if (plain.byteLength > MAX_PLAINTEXT)
      throw Error(
        "Problem Tree storage limit reached. Shorten notes or remove a branch.",
      );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: AAD, tagLength: 128 },
      key,
      plain,
    );
    const result: ProblemTreeEnvelope = {
      version: 1,
      algorithm: "AES-GCM",
      iv: b64(iv),
      ciphertext: b64(new Uint8Array(ciphertext)),
    };
    if (!isProblemTreeEnvelope(result))
      throw Error("Encrypted Problem Tree is too large.");
    return result;
  } finally {
    plain.fill(0);
  }
}
export async function decryptProblemTree(
  envelope: ProblemTreeEnvelope,
  key: CryptoKey,
): Promise<ProblemTreeData> {
  if (!isProblemTreeEnvelope(envelope))
    throw Error("Invalid encrypted JSON. Restore a backup.");
  let bytes: Uint8Array<ArrayBuffer> | undefined;
  try {
    bytes = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: from64(envelope.iv),
          additionalData: AAD,
          tagLength: 128,
        },
        key,
        from64(envelope.ciphertext),
      ),
    );
    const data: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (!validTree(data)) throw Error("Invalid tree");
    return data;
  } catch {
    // Never fall back to an empty tree if the key changed or ciphertext is damaged.
    throw Error(
      "Unable to decrypt Problem Tree. Check the original PROBLEM_TREE_KEY or restore an encrypted backup.",
    );
  } finally {
    bytes?.fill(0);
  }
}
