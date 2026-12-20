import { isSelfManage } from "./self-manage-schema.cjs";
import type {
  Notespace,
  PageNode,
  WorkspaceIndex,
  SelfManageData,
} from "@/types/workspace";
import type { WorkspaceStorage } from "./storage";
import { embedImage } from "./images";
import {
  allPages,
  escapeHtml,
  IMAGE_RE,
  metadata,
  newBlock,
  now,
  pages,
} from "./tree";

export const RECOVERY_FORMAT = "vbook-recovery-v1";
export type RecoveryBackup = {
  format: typeof RECOVERY_FORMAT;
  selfManage?: SelfManageData;
  exportedAt: string;
  sourceRevision: string | null;
  notespaces: { name: string; data: unknown[] }[];
  unavailable: string[];
};
export type PullRecovery = { phase: "checking" | "preparing" | "replacing" };
export type LocalRecoveryEntry = {
  id: string;
  exportedAt: string;
  notespaceCount: number;
  unavailableCount: number;
  hasSelfManage?: boolean;
};

export function assertNotOlder(
  remote: WorkspaceIndex,
  baseGeneration: number | null,
) {
  if (baseGeneration !== null && (remote.generation ?? 0) < baseGeneration)
    throw Error(
      "The deployed GitHub index is older than this device. Wait for Vercel Ready and retry.",
    );
}

function timedSignal(parent?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (parent?.aborted) abort();
  else parent?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 25000);
  return {
    signal: controller.signal,
    stop: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", abort);
    },
  };
}
function requireActive(signal?: AbortSignal) {
  if (signal?.aborted) throw Error("Recovery cancelled.");
}

function location(ns: Notespace, p: PageNode) {
  return ns.name + " / " + p.title + " [" + p.key + "]";
}

/**
 * A portable backup of every Notespace. Locally saved content must decode
 * successfully. Uncached OLD published content may have been removed from
 * the deployment; explicitly mark only those unavailable remote assets.
 */
export async function buildRecoveryBackup(
  storage: WorkspaceStorage,
  spaces: Notespace[],
  revision: string | null,
  signal?: AbortSignal,
  selfManage?: SelfManageData,
): Promise<RecoveryBackup> {
  const original = new Map(allPages(spaces).map((p) => [p.key, p]));
  if ([...storage.drafts].some((k) => !original.has(k)))
    throw Error(
      "A local draft is not in the workspace index. Replacement blocked.",
    );
  const copies = metadata(spaces);
  const unavailable: string[] = [];
  for (const ns of copies) {
    for (const p of pages(ns.treeData)) {
      requireActive(signal);
      const source = original.get(p.key)!;
      // Failure to decode a local page/image always aborts the backup.
      let blocks = await storage.localPageData(source);
      if (!blocks) {
        if (storage.drafts.has(p.key) || !p.rev)
          throw Error("Local draft could not be read: " + location(ns, p));
        const timeout = timedSignal(signal);
        try {
          blocks = await storage.pageData(source, false, timeout.signal);
        } catch {
          requireActive(signal);
          const message =
            "Previously published page unavailable: " +
            location(ns, p) +
            " (revision " +
            p.rev +
            ")";
          unavailable.push(message);
          blocks = [
            {
              ...newBlock("text"),
              type: "text",
              fontSize: "16px",
              color: "#e2e8f0",
              content: escapeHtml(message),
            },
          ];
        } finally {
          timeout.stop();
        }
      }
      for (const b of blocks) {
        requireActive(signal);
        if (b.type !== "image" || !b.src || !IMAGE_RE.test(b.src)) continue;
        const timeout = timedSignal(signal);
        try {
          b.src = await embedImage(b.src, timeout.signal);
        } catch {
          requireActive(signal);
          const message =
            "Previously published image unavailable: " +
            location(ns, p) +
            " — " +
            b.src;
          unavailable.push(message);
          b.caption = b.caption ? b.caption + "\n" + message : message;
          b.src = ""; // Avoid an unusable reference when re-importing the backup.
        } finally {
          timeout.stop();
        }
      }
      p.blocks = blocks;
      const record = p as unknown as Record<string, unknown>;
      delete record.key;
      delete record.rev;
      delete record.images;
      delete record.blockCount;
    }
  }
  requireActive(signal);
  return {
    format: RECOVERY_FORMAT,
    selfManage: selfManage ? structuredClone(selfManage) : undefined,
    exportedAt: now(),
    sourceRevision: revision,
    notespaces: copies.map((ns) => ({ name: ns.name, data: ns.treeData })),
    unavailable,
  };
}

export function readRecoveryBackup(value: unknown): RecoveryBackup | null {
  const b = value as Partial<RecoveryBackup> | null;
  if (b?.format !== RECOVERY_FORMAT) return null;
  if (
    !Array.isArray(b.notespaces) ||
    !b.notespaces.length ||
    b.notespaces.some(
      (ns) => !ns || typeof ns.name !== "string" || !Array.isArray(ns.data),
    ) ||
    !Array.isArray(b.unavailable) ||
    b.unavailable.some((v) => typeof v !== "string")
  )
    throw Error("Invalid vBook recovery backup.");
  if (b.selfManage !== undefined && !isSelfManage(b.selfManage))
    throw Error("Invalid Self Manage backup.");
  return b as RecoveryBackup;
}
