import type {
  Block,
  LocalMeta,
  PageNode,
  PageSnapshot,
  StoredBlock,
  StoredPage,
} from "@/types/workspace";
import {
  FORMAT,
  KEY_RE,
  SHA_RE,
  key,
  normalizeBlock,
  validateIndex,
} from "./tree";
import type { LocalRecoveryEntry, RecoveryBackup } from "./recovery";
import { blobDataURL, dataURLBlob, embedImage, gitSHA } from "./images";
const RECOVERY_CATALOG = "local-recovery-catalog-v1";
const RECOVERY_PREFIX = "local-recovery-v1:";
const DB_NAME = "vbook-workspace-v3"; // Compatible with the previous ZIP's IndexedDB schema.
const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const done = (tx: IDBTransaction) =>
  new Promise<void>((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onabort = tx.onerror = () =>
      no(tx.error || Error("Storage transaction failed"));
  });
export function encodePage(p: PageNode, dirty: 0 | 1 = 1): PageSnapshot {
  const images = new Map<string, Blob>();
  const blocks: StoredBlock[] = structuredClone(p.blocks || []).map(
    (b: Block, i: number) => {
      if (b.type === "image" && /^data:/i.test(b.src)) {
        const imageKey = p.key + ":" + (b.id || i);
        images.set(imageKey, dataURLBlob(b.src));
        const { src, ...rest } = b;
        return { ...rest, localImage: imageKey };
      }
      return b;
    },
  );
  return { record: { key: p.key, dirty, blocks }, images };
}
export async function publishedIndex(signal?: AbortSignal) {
  const r = await fetch("/data/index.json", { cache: "no-store", signal });
  if (r.status === 404) return null;
  if (!r.ok)
    throw Error("Cannot load published index (HTTP " + r.status + ").");
  return validateIndex(await r.json());
}
function openDB(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("meta");
      const p = r.result.createObjectStore("pages", { keyPath: "key" });
      p.createIndex("dirty", "dirty");
      r.result.createObjectStore("images");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(Error("Close other vBook tabs and try again."));
  });
}
async function fetchPage(p: PageNode, signal?: AbortSignal): Promise<Block[]> {
  if (!KEY_RE.test(p.key) || !SHA_RE.test(p.rev || ""))
    throw Error("Page has no saved data.");
  const r = await fetch("/data/pages/" + p.key + "-" + p.rev + ".json", {
    cache: "no-store",
    signal,
  });
  if (!r.ok)
    throw Error(
      "Page unavailable. Wait for the GitHub deployment or restore a backup.",
    );
  const bytes = new Uint8Array(await r.arrayBuffer());
  if ((await gitSHA(bytes)) !== p.rev)
    throw Error("Page version mismatch. Reload after deployment.");
  const value = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(value.blocks)) throw Error("Invalid page data.");
  return value.blocks.map((b: unknown) => normalizeBlock(b));
}
export type StorageStatus =
  "Loading…" | "Saving…" | "Saved" | "Save failed" | "Storage unavailable";
export class WorkspaceStorage {
  private db?: IDBDatabase;
  private releaseLock?: () => void;
  private sequence = 0;
  private pendingMeta: LocalMeta | null = null;
  private pendingPages = new Map<string, PageSnapshot>();
  private liveKeys = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private failure: Error | null = null;
  readonly drafts = new Set<string>();
  constructor(
    private notify: (status: StorageStatus, error?: string) => void,
  ) {}
  get pending() {
    return !!(this.pendingMeta || this.pendingPages.size || this.failure);
  }
  private get database() {
    if (!this.db) throw Error("Storage unavailable.");
    return this.db;
  }
  async open(): Promise<LocalMeta | undefined> {
    if (navigator.locks) {
      await new Promise<void>((ok, no) => {
        navigator.locks
          .request(DB_NAME, { ifAvailable: true }, async (lock) => {
            if (!lock) {
              no(
                Error(
                  "vBook is already open in another tab. Close it and reload.",
                ),
              );
              return;
            }
            ok();
            await new Promise<void>((release) => {
              this.releaseLock = release;
            });
          })
          .catch(no);
      });
    }
    this.db = await openDB();
    this.drafts.clear();
    this.liveKeys.clear();
    const local = await this.get<LocalMeta>("meta", "workspace");
    this.sequence = local?.sequence || 0;
    const tx = this.database.transaction("pages"),
      store = tx.objectStore("pages");
    const dirty = await req(store.index("dirty").getAllKeys(1));
    for (const k of dirty) this.drafts.add(String(k));
    if (local)
      for (const ns of local.notespaces)
        for (const p of walkPages(ns.treeData)) this.liveKeys.add(p.key);
    navigator.storage?.persist?.().catch(() => {});
    return local;
  }
  private get<T>(store: string, k: string): Promise<T | undefined> {
    return req(
      this.database.transaction(store).objectStore(store).get(k),
    ) as Promise<T | undefined>;
  }
  queueMeta(meta: LocalMeta, keys: Set<string>) {
    this.liveKeys = new Set(keys);
    this.pendingMeta = structuredClone(meta);
    for (const k of this.drafts) if (!keys.has(k)) this.drafts.delete(k);
    this.schedule();
  }
  queuePage(p: PageNode, dirty: 0 | 1 = 1) {
    const snapshot = encodePage(p, dirty);
    this.pendingPages.set(p.key, snapshot);
    if (dirty) this.drafts.add(p.key);
    else this.drafts.delete(p.key);
    this.schedule();
  }
  private schedule() {
    this.notify("Saving…");
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush().catch(() => {});
    }, 30);
  }
  private async write(
    meta: LocalMeta | null,
    batch: Map<string, PageSnapshot>,
    live: Set<string>,
    invalidate = new Set<string>(),
    backup?: RecoveryBackup,
  ) {
    const tx = this.database.transaction(
        ["meta", "pages", "images"],
        "readwrite",
      ),
      completion = done(tx);
    const ms = tx.objectStore("meta"),
      ps = tx.objectStore("pages"),
      ims = tx.objectStore("images");
    try {
      const prior: LocalMeta | undefined = await req(ms.get("workspace"));
      if ((prior?.sequence || 0) !== this.sequence)
        throw Error(
          "vBook changed in another tab. Export notes before reloading.",
        );
      if (!prior && !meta) throw Error("Workspace index missing.");
      // Keep the recovery copy and replace the live workspace in ONE transaction.
      // If quota, another tab or any write fails, both changes are rolled back.
      if (backup) {
        const catalog = (await req(ms.get(RECOVERY_CATALOG))) as
          LocalRecoveryEntry[] | undefined;
        const entry: LocalRecoveryEntry = {
          id: key(),
          exportedAt: backup.exportedAt,
          notespaceCount: backup.notespaces.length,
          unavailableCount: backup.unavailable.length,
          hasSelfManage: backup.selfManage !== undefined,
        };
        ms.add(backup, RECOVERY_PREFIX + entry.id);
        ms.put([entry, ...(catalog || [])], RECOVERY_CATALOG);
      }
      // Only structural metadata changes require scanning deleted page keys.
      if (meta)
        for (const k of await req(ps.getAllKeys())) {
          if (live.has(String(k)) && !invalidate.has(String(k))) continue;
          const old: StoredPage | undefined = await req(ps.get(k));
          for (const b of old?.blocks || [])
            if ("localImage" in b) ims.delete(b.localImage);
          ps.delete(k);
        }
      for (const [k, snap] of batch) {
        if (!live.has(k)) continue;
        const old: StoredPage | undefined = await req(ps.get(k));
        for (const b of old?.blocks || [])
          if ("localImage" in b && !snap.images.has(b.localImage))
            ims.delete(b.localImage);
        for (const [k, img] of snap.images) ims.put(img, k);
        ps.put(snap.record);
      }
      ms.put({ ...prior, ...meta, sequence: this.sequence + 1 }, "workspace");
      await completion;
      this.sequence++;
    } catch (e) {
      try {
        tx.abort();
      } catch {}
      await completion.catch(() => {});
      throw e;
    }
  }
  flush(): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const next = this.chain
      .catch(() => {})
      .then(async () => {
        const meta = this.pendingMeta,
          batch = new Map(this.pendingPages),
          live = new Set(this.liveKeys);
        if (!meta && !batch.size) {
          if (this.failure) throw this.failure;
          return;
        }
        try {
          await this.write(meta, batch, live);
          if (this.pendingMeta === meta) this.pendingMeta = null;
          for (const [k, v] of batch)
            if (this.pendingPages.get(k) === v) this.pendingPages.delete(k);
          this.failure = null;
          this.notify(
            this.pendingMeta || this.pendingPages.size ? "Saving…" : "Saved",
          );
        } catch (e) {
          this.failure = e instanceof Error ? e : Error(String(e));
          this.notify("Save failed", this.failure.message);
          throw this.failure;
        }
      });
    this.chain = next;
    return next;
  }
  /** Apply a verified newer index atomically and evict stale clean page/image caches. */
  async adoptRemote(
    meta: LocalMeta,
    live: Set<string>,
    invalidate: Set<string>,
    discardLocal = false,
    backup?: RecoveryBackup,
  ) {
    await this.flush();
    if (discardLocal && !backup)
      throw Error("An automatic local recovery backup is required.");
    if (this.drafts.size && !discardLocal)
      throw Error("Local page edits exist; pull cancelled.");
    const next = this.chain.then(async () => {
      this.notify("Saving…");
      try {
        // Manual replacement saves the recovery backup atomically. Invalidate ALL cached
        // pages, including dirty pages whose previously published SHA is unchanged.
        await this.write(
          meta,
          new Map(),
          live,
          discardLocal ? new Set(live) : invalidate,
          backup,
        );
        this.liveKeys = new Set(live);
        if (discardLocal) this.drafts.clear();
        this.notify("Saved");
      } catch (e) {
        this.notify("Save failed", e instanceof Error ? e.message : String(e));
        throw e;
      }
    });
    this.chain = next;
    return next;
  }
  async listLocalRecoveryBackups(): Promise<LocalRecoveryEntry[]> {
    return (
      (await this.get<LocalRecoveryEntry[]>("meta", RECOVERY_CATALOG)) || []
    );
  }

  async readLocalRecoveryBackup(
    id: string,
  ): Promise<RecoveryBackup | undefined> {
    if (!KEY_RE.test(id)) throw Error("Invalid recovery backup ID.");
    return this.get<RecoveryBackup>("meta", RECOVERY_PREFIX + id);
  }

  async deleteLocalRecoveryBackup(id: string) {
    if (!KEY_RE.test(id)) throw Error("Invalid recovery backup ID.");
    await this.flush();
    const next = this.chain.then(async () => {
      const tx = this.database.transaction("meta", "readwrite");
      const completion = done(tx);
      const store = tx.objectStore("meta");
      try {
        const catalog = (await req(store.get(RECOVERY_CATALOG))) as
          LocalRecoveryEntry[] | undefined;
        store.delete(RECOVERY_PREFIX + id);
        store.put(
          (catalog || []).filter((entry) => entry.id !== id),
          RECOVERY_CATALOG,
        );
        await completion;
      } catch (e) {
        try {
          tx.abort();
        } catch {}
        await completion.catch(() => {});
        throw e;
      }
    });
    this.chain = next;
    return next;
  }

  private async decode(
    record: StoredPage,
    images?: Map<string, Blob>,
  ): Promise<Block[]> {
    const blocks: Block[] = [];
    for (const b of structuredClone(record.blocks)) {
      if ("localImage" in b) {
        const blob =
          images?.get(b.localImage) ||
          (await this.get<Blob>("images", b.localImage));
        if (!blob)
          throw Error("A saved image is missing. Restore from a backup.");
        const { localImage, ...rest } = b;
        blocks.push(normalizeBlock({ ...rest, src: await blobDataURL(blob) }));
      } else blocks.push(normalizeBlock(b));
    }
    return blocks;
  }
  /** Read data actually present on this device; never fetch a published page. */
  async localPageData(p: PageNode): Promise<Block[] | null> {
    if (p.blocks) return structuredClone(p.blocks);
    const pending = this.pendingPages.get(p.key);
    if (pending) return this.decode(pending.record, pending.images);
    await this.chain;
    const local = await this.get<StoredPage>("pages", p.key);
    return local ? this.decode(local) : null;
  }
  async pageData(
    p: PageNode,
    embed = false,
    signal?: AbortSignal,
  ): Promise<Block[]> {
    let blocks: Block[];
    if (p.blocks) blocks = structuredClone(p.blocks);
    else if (this.pendingPages.has(p.key)) {
      const s = this.pendingPages.get(p.key)!;
      blocks = await this.decode(s.record, s.images);
    } else {
      await this.chain.catch(() => {});
      const local = await this.get<StoredPage>("pages", p.key);
      blocks = local ? await this.decode(local) : await fetchPage(p, signal);
    }
    if (embed)
      for (const b of blocks)
        if (b.type === "image" && b.src)
          b.src = await embedImage(b.src, signal);
    return blocks;
  }
  async markClean(p: PageNode) {
    const record = await this.get<StoredPage>("pages", p.key);
    if (record) this.queuePage({ ...p, blocks: await this.decode(record) }, 0);
    this.drafts.delete(p.key);
  }
  async close() {
    try {
      if (this.db) await this.flush();
    } catch {}
    this.db?.close();
    this.db = undefined;
    this.releaseLock?.();
  }
}
function* walkPages(
  nodes: LocalMeta["notespaces"][number]["treeData"],
): Generator<PageNode> {
  for (const n of nodes)
    if (n.type === "page") yield n;
    else yield* walkPages(n.children);
}
