import type {
  Notespace,
  SelfManageData,
  PageNode,
  SyncStep,
  WorkspaceIndex,
} from "@/types/workspace";
import {
  allPages,
  FORMAT,
  IMAGE_RE,
  key,
  metadata,
  pages,
  validateIndex,
} from "./tree";
import { dataURLBlob, gitSHA, imageExtension, toBase64 } from "./images";
export function initialSteps(): SyncStep[] {
  return [
    {
      id: "auth",
      label: "1. Verify Admin Password",
      status: "idle",
      detail: "Waiting for password verification...",
    },
    {
      id: "pack",
      label: "2. Find changed pages",
      status: "idle",
      detail: "Compare local drafts.",
    },
    {
      id: "sha",
      label: "3. Stage changed pages and images",
      status: "idle",
      detail: "Upload changed files only.",
    },
    {
      id: "put",
      label: "4. Publish index and commit",
      status: "idle",
      detail: "Update main in one commit.",
    },
  ];
}
type ApiResult = {
  ok: boolean;
  error?: string;
  sha?: string;
  revision?: string | null;
  generation?: number;
  commitSha?: string;
  deletedPages?: number;
  deletedImages?: number;
};
type Change = { rev: string; images: string[]; blockCount: number };
async function call(
  action: string,
  password: string,
  extra: Record<string, unknown> = {},
): Promise<ApiResult> {
  const r = await fetch("/api/github-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, password, ...extra }),
  });
  let data: ApiResult;
  try {
    data = await r.json();
  } catch {
    throw Error("GitHub Sync API unavailable.");
  }
  if (!r.ok || !data.ok) throw Error(data.error || "HTTP " + r.status);
  return data;
}
async function stage(
  bytes: Uint8Array<ArrayBuffer>,
  sha: string,
  password: string,
) {
  let transport: Uint8Array = bytes,
    encoding = "base64";
  if (
    bytes.byteLength > 1024 * 1024 &&
    typeof CompressionStream === "function"
  ) {
    const gz = new Uint8Array(
      await new Response(
        new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip")),
      ).arrayBuffer(),
    );
    if (gz.length < bytes.length * 0.9) {
      transport = gz;
      encoding = "gzip-base64";
    }
  }
  const data = await call("stage", password, {
    content: toBase64(transport),
    encoding,
    sha,
  });
  if (data.sha !== sha) throw Error("GitHub returned an unexpected blob hash.");
}
export interface SyncInput {
  selfManage: SelfManageData;
  notespaces: Notespace[];
  activeNotespaceId: string;
  baseRevision: string | null;
  dirtyKeys: Set<string>;
  readPage: (p: PageNode) => Promise<import("@/types/workspace").Block[]>;
  password: string;
  progress: (i: number, status: SyncStep["status"], detail: string) => void;
}
export async function publishWorkspace(input: SyncInput) {
  const { notespaces, activeNotespaceId, baseRevision, password, progress } =
    input;
  progress(0, "active", "Verifying admin password…");
  const status = await call("status", password, { baseRevision });
  if (status.revision !== baseRevision)
    throw Error(
      "GitHub index changed. Export local notes before resolving the conflict.",
    );
  progress(0, "done", "Password verified. Repository revision matched.");
  progress(1, "active", "Identifying changed pages…");
  const index: WorkspaceIndex = {
    format: FORMAT,
    selfManage: input.selfManage,
    revision: key(),
    generation: (status.generation ?? 0) + 1,
    activeNotespaceId,
    notespaces: metadata(notespaces),
  };
  const dirty = allPages(notespaces).filter(
    (p) => input.dirtyKeys.has(p.key) || !p.rev,
  );
  const existing = new Set(allPages(notespaces).flatMap((p) => p.images || []));
  const staged = new Set<string>(),
    changed = new Map<string, Change>();
  progress(
    1,
    "done",
    dirty.length + " changed pages; checking removed references.",
  );
  progress(2, "active", "Staging changed images and page JSON…");
  for (let i = 0; i < dirty.length; i++) {
    const p = dirty[i],
      blocks = await input.readPage(p),
      refs = new Set<string>();
    for (const b of blocks) {
      if (b.type !== "image" || !b.src) continue;
      if (/^data:/i.test(b.src)) {
        const blob = dataURLBlob(b.src);
        const ext = imageExtension(blob.type);
        if (!ext) throw Error("Unsupported image format.");
        const bytes = new Uint8Array(await blob.arrayBuffer()),
          sha = await gitSHA(bytes),
          ref = "/data/images/" + sha + "." + ext;
        if (!existing.has(ref) && !staged.has(sha)) {
          await stage(bytes, sha, password);
          staged.add(sha);
        }
        b.src = ref;
      } else {
        const match = IMAGE_RE.exec(b.src);
        if (!match) throw Error("Image URL is not a managed image.");
        if (!existing.has(b.src) && !staged.has(match[1])) {
          const r = await fetch(b.src, { cache: "no-store" });
          if (!r.ok) throw Error("Missing image " + b.src);
          const bytes = new Uint8Array(await r.arrayBuffer()),
            sha = await gitSHA(bytes);
          if (sha !== match[1]) throw Error("Image version mismatch.");
          await stage(bytes, sha, password);
          staged.add(sha);
        }
      }
      refs.add(b.src);
    }
    const bytes = new TextEncoder().encode(JSON.stringify({ blocks })),
      rev = await gitSHA(bytes);
    if (rev !== p.rev && !staged.has(rev)) {
      await stage(bytes, rev, password);
      staged.add(rev);
    }
    changed.set(p.key, {
      rev,
      images: [...refs].sort(),
      blockCount: blocks.length,
    });
    if (i === dirty.length - 1 || i % 5 === 0)
      progress(2, "active", i + 1 + " / " + dirty.length + " pages staged.");
  }
  for (const ns of index.notespaces)
    for (const p of pages(ns.treeData))
      if (changed.has(p.key)) Object.assign(p, changed.get(p.key));
  validateIndex(index);
  const bytes = new TextEncoder().encode(JSON.stringify(index)),
    sha = await gitSHA(bytes);
  await stage(bytes, sha, password);
  progress(2, "done", "Changed blobs staged.");
  progress(3, "active", "Publishing index and removing unreferenced files…");
  const result = await call("publish", password, {
    baseRevision,
    indexSha: sha,
  });
  return { index, changed, result };
}
