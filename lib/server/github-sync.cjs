const { isSelfManage } = require("../workspace/self-manage-schema.cjs");
("use strict");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const FORMAT = "vbook-workspace-v3",
  INDEX_PATH = "public/data/index.json";
const SHA = /^[a-f0-9]{40}$/,
  KEY = /^[a-f0-9]{32}$/;
const IMAGE =
  /^\/data\/images\/([a-f0-9]{40})\.(webp|jpg|png|gif|bmp|avif|ico)$/;
const MAX_BLOB = 24 * 1024 * 1024; // Node deployment. Serverless platforms may impose smaller request limits.
const MAX_JSON = 34 * 1024 * 1024;
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, msg) => {
  throw new HttpError(status, msg);
};
function blobSha(bytes) {
  return crypto
    .createHash("sha1")
    .update("blob " + bytes.length + "\0")
    .update(bytes)
    .digest("hex");
}
function validPassword(value, secret) {
  if (typeof value !== "string" || value.length > 1024) return false;
  return crypto.timingSafeEqual(
    crypto.createHash("sha256").update(value).digest(),
    crypto.createHash("sha256").update(secret).digest(),
  );
}
function envConfig(env = process.env) {
  const cfg = {
    token: env.GITHUB_TOKEN,
    password: env.ADMIN_PASSWORD,
    problemTreeKey: env.PROBLEM_TREE_KEY,
    owner: env.GITHUB_OWNER || "LorVengroth",
    repo: env.GITHUB_REPO || "vBook",
    branch: env.GITHUB_BRANCH || "main",
  };
  if (!cfg.token || !cfg.password || cfg.password.length < 12)
    fail(
      503,
      "Configure GITHUB_TOKEN and ADMIN_PASSWORD (at least 12 characters) on the server.",
    );
  if (
    !/^[A-Za-z0-9_.-]+$/.test(cfg.owner) ||
    !/^[A-Za-z0-9_.-]+$/.test(cfg.repo) ||
    !/^[A-Za-z0-9_./-]+$/.test(cfg.branch) ||
    cfg.branch.includes("..")
  )
    fail(503, "Invalid server repository configuration.");
  return cfg;
}
function validateIndex(index) {
  if (
    index?.format !== FORMAT ||
    !KEY.test(index.revision || "") ||
    (index.generation !== undefined &&
      (!Number.isSafeInteger(index.generation) || index.generation < 1)) ||
    !Array.isArray(index.notespaces) ||
    !index.notespaces.length
  )
    fail(
      422,
      "Invalid or legacy index. Back up and migrate existing data before syncing.",
    );
  if (index.selfManage !== undefined && !isSelfManage(index.selfManage))
    fail(422, "Invalid Self Manage JSON.");
  const files = new Map(),
    keys = new Set(),
    nsIds = new Set();
  for (const ns of index.notespaces) {
    if (
      typeof ns.id !== "string" ||
      nsIds.has(ns.id) ||
      typeof ns.name !== "string" ||
      !Array.isArray(ns.treeData)
    )
      fail(422, "Invalid Notespace.");
    nsIds.add(ns.id);
    const nodes = [...ns.treeData],
      ids = new Set();
    while (nodes.length) {
      const node = nodes.pop();
      if (
        !node ||
        typeof node.id !== "string" ||
        ids.has(node.id) ||
        typeof node.title !== "string"
      )
        fail(422, "Invalid or duplicate node.");
      ids.add(node.id);
      if (node.type === "folder") {
        if (!Array.isArray(node.children))
          fail(422, "Invalid folder children.");
        for (const child of node.children) nodes.push(child);
        continue;
      }
      if (
        node.type !== "page" ||
        !KEY.test(node.key || "") ||
        keys.has(node.key) ||
        !SHA.test(node.rev || "") ||
        !Array.isArray(node.images) ||
        "blocks" in node
      )
        fail(422, "Invalid page metadata.");
      keys.add(node.key);
      files.set(
        "public/data/pages/" + node.key + "-" + node.rev + ".json",
        node.rev,
      );
      for (const img of node.images) {
        const match = typeof img === "string" && IMAGE.exec(img);
        if (!match) fail(422, "Invalid managed image reference.");
        files.set("public" + img, match[1]);
      }
    }
  }
  if (!nsIds.has(index.activeNotespaceId))
    fail(422, "Invalid active Notespace.");
  return files;
}
function planChanges(oldFiles, newFiles, indexSha) {
  const entries = [],
    removed = { deletedPages: 0, deletedImages: 0 };
  for (const [path, sha] of newFiles) {
    if (oldFiles.get(path) !== sha)
      entries.push({ path, sha, mode: "100644", type: "blob" });
  }
  for (const path of oldFiles.keys())
    if (!newFiles.has(path)) {
      entries.push({ path, sha: null, mode: "100644", type: "blob" });
      if (path.startsWith("public/data/pages/")) removed.deletedPages++;
      else if (path.startsWith("public/data/images/")) removed.deletedImages++;
    }
  entries.push({
    path: INDEX_PATH,
    sha: indexSha,
    mode: "100644",
    type: "blob",
  });
  return { entries, ...removed };
}
function createGitHub(cfg, fetcher = fetch) {
  const root =
    "https://api.github.com/repos/" +
    encodeURIComponent(cfg.owner) +
    "/" +
    encodeURIComponent(cfg.repo);
  async function call(path, options = {}) {
    const { method = "GET", body, raw = false, allow404 = false } = options;
    let r;
    try {
      r = await fetcher(root + path, {
        method,
        headers: {
          Accept: raw
            ? "application/vnd.github.raw+json"
            : "application/vnd.github+json",
          Authorization: "Bearer " + cfg.token,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "vBook-sync",
          "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });
    } catch (e) {
      fail(
        502,
        "GitHub request failed or timed out. Retry after checking your connection.",
      );
    }
    if (r.status === 404 && allow404) return null;
    if (!r.ok) {
      if (r.status === 401 || r.status === 403)
        fail(
          502,
          "GitHub authorization/rate limit error. Check repository permissions and API limits.",
        );
      if (r.status === 409 || r.status === 422)
        fail(
          409,
          "GitHub rejected the update. Check branch protection, references or concurrent commits.",
        );
      fail(
        502,
        "GitHub request failed (HTTP " +
          r.status +
          "). Check repository and branch configuration.",
      );
    }
    return raw ? Buffer.from(await r.arrayBuffer()) : r.json();
  }
  const branchPath = cfg.branch.split("/").map(encodeURIComponent).join("/");
  async function head() {
    const ref = await call("/git/ref/heads/" + branchPath);
    const commit = await call("/git/commits/" + ref.object.sha);
    return { sha: ref.object.sha, treeSha: commit.tree.sha };
  }
  async function oldIndex(commitSha) {
    const bytes = await call(
      "/contents/" + INDEX_PATH + "?ref=" + encodeURIComponent(commitSha),
      { raw: true, allow404: true },
    );
    if (!bytes) return null;
    let parsed;
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
    } catch {
      fail(
        409,
        "Existing repository index is not valid vBook JSON. Back up before migration.",
      );
    }
    try {
      validateIndex(parsed);
    } catch {
      fail(
        409,
        "Existing repository index is not vBook v3. Back up/migrate it before syncing; it will not be overwritten.",
      );
    }
    return parsed;
  }
  async function stage(bytes, sha) {
    const r = await call("/git/blobs", {
      method: "POST",
      body: { content: bytes.toString("base64"), encoding: "base64" },
    });
    if (r.sha !== sha) fail(502, "GitHub blob verification failed.");
    return r.sha;
  }
  async function readBlob(sha) {
    const r = await call("/git/blobs/" + sha);
    if (r.encoding !== "base64" || typeof r.content !== "string")
      fail(502, "GitHub returned an unsupported blob.");
    const bytes = Buffer.from(r.content, "base64");
    if (blobSha(bytes) !== sha) fail(502, "Staged blob verification failed.");
    return bytes;
  }
  async function commit(headInfo, entries) {
    // Split large change sets into temporary trees, then make ONE commit and a non-force ref update.
    let treeSha = headInfo.treeSha;
    for (let i = 0; i < entries.length; i += 400) {
      const tree = await call("/git/trees", {
        method: "POST",
        body: { base_tree: treeSha, tree: entries.slice(i, i + 400) },
      });
      treeSha = tree.sha;
    }
    const commit = await call("/git/commits", {
      method: "POST",
      body: {
        message: "chore(vbook): sync notes and remove unused files",
        tree: treeSha,
        parents: [headInfo.sha],
      },
    });
    // Check for concurrent changes immediately before the final fast-forward update.
    const latest = await call("/git/ref/heads/" + branchPath);
    if (latest.object.sha !== headInfo.sha)
      fail(
        409,
        "Repository changed during sync. Retry; no partial commit was published.",
      );
    await call("/git/refs/heads/" + branchPath, {
      method: "PATCH",
      body: { sha: commit.sha, force: false },
    });
    return commit.sha;
  }
  return { head, oldIndex, stage, readBlob, commit };
}
function checkBase(expected, remote) {
  if (expected !== null && !KEY.test(expected || ""))
    fail(400, "Invalid base revision.");
  if (expected !== (remote?.revision ?? null))
    fail(
      409,
      "GitHub data changed since this browser loaded it. Export local edits, then reconcile with the latest index. Nothing was overwritten.",
    );
}
function decodeBase64(content) {
  if (
    typeof content !== "string" ||
    content.length > Math.ceil(MAX_BLOB / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(content) ||
    content.length % 4 !== 0
  )
    fail(413, "Invalid or oversized blob (24 MiB maximum on the Node server).");
  const bytes = Buffer.from(content, "base64");
  if (bytes.length > MAX_BLOB || bytes.toString("base64") !== content)
    fail(400, "Invalid Base64 blob.");
  return bytes;
}
async function handleAction(body, cfg, github) {
  if (!validPassword(body?.password, cfg.password))
    fail(401, "Invalid admin password.");
  // Reuse the real server-side admin password check above. No GitHub
  // operation is needed to unlock; the key is never published in JSON.
  if (body.action === "problem-tree-key") {
    if (
      typeof cfg.problemTreeKey !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(cfg.problemTreeKey)
    )
      fail(503, "Configure PROBLEM_TREE_KEY on Vercel (64 hex characters).");
    return {
      ok: true,
      key: Buffer.from(cfg.problemTreeKey, "hex").toString("base64"),
    };
  }
  if (body.action === "stage") {
    if (!SHA.test(body.sha || "")) fail(400, "Invalid blob hash.");
    let bytes = decodeBase64(body.content);
    if (body.encoding === "gzip-base64") {
      try {
        bytes = zlib.gunzipSync(bytes, { maxOutputLength: MAX_BLOB });
      } catch {
        fail(413, "Invalid or oversized compressed blob.");
      }
    } else if (body.encoding !== undefined && body.encoding !== "base64")
      fail(400, "Invalid blob encoding.");
    if (blobSha(bytes) !== body.sha)
      fail(422, "Blob hash does not match content.");
    await github.stage(bytes, body.sha);
    return { ok: true, sha: body.sha };
  }
  if (body.action === "status" || body.action === "publish") {
    const head = await github.head();
    const previous = await github.oldIndex(head.sha);
    checkBase(body.baseRevision, previous);
    const oldFiles = previous ? validateIndex(previous) : new Map();
    if (body.action === "status")
      return {
        ok: true,
        revision: previous?.revision ?? null,
        generation: previous?.generation ?? 0,
      };
    if (!SHA.test(body.indexSha || "")) fail(400, "Invalid index blob hash.");
    const bytes = await github.readBlob(body.indexSha);
    let index;
    try {
      index = JSON.parse(bytes.toString("utf8"));
    } catch {
      fail(422, "Staged index is not valid JSON.");
    }
    if (index?.revision === previous?.revision)
      fail(422, "New index must use a new revision.");
    if (index?.generation !== (previous?.generation ?? 0) + 1)
      fail(
        409,
        "Invalid sync generation. Reload the upgraded website and retry.",
      );
    // Prevent old vBook clients from accidentally deleting this new field.
    if (previous?.selfManage !== undefined && index?.selfManage === undefined)
      fail(409, "Update vBook on this device before syncing Self Manage.");
    if (
      previous?.selfManage?.routine !== undefined &&
      index?.selfManage?.routine === undefined
    )
      fail(409, "Update vBook on this device before syncing Routine Tracking.");
    if (
      previous?.selfManage?.problemTree !== undefined &&
      index?.selfManage?.problemTree === undefined
    )
      fail(
        409,
        "Update vBook before syncing: encrypted Problem Tree must not be removed.",
      );
    if (
      previous?.selfManage?.improvement !== undefined &&
      index?.selfManage?.improvement === undefined
    )
      fail(
        409,
        "Update vBook before syncing: Improvement and My Quotes must not be removed.",
      );
    if (
      previous?.selfManage?.lifeGoals !== undefined &&
      index?.selfManage?.lifeGoals === undefined
    )
      fail(409, "Update vBook before syncing: Life Goals must not be removed.");
    const newFiles = validateIndex(index);
    const diff = planChanges(oldFiles, newFiles, body.indexSha);
    const commitSha = await github.commit(head, diff.entries);
    return {
      ok: true,
      commitSha,
      revision: index.revision,
      deletedPages: diff.deletedPages,
      deletedImages: diff.deletedImages,
    };
  }
  fail(400, "Unknown sync action.");
}
async function readBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body))
      return req.body;
    try {
      return JSON.parse(String(req.body));
    } catch {
      fail(400, "Invalid JSON request.");
    }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_JSON) fail(413, "Request is too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail(400, "Invalid JSON request.");
  }
}
const failedAttempts = new Map();
function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}
async function handler(req, res) {
  if (req.method !== "POST")
    return send(res, 405, { ok: false, error: "Use POST." });
  // Reject cross-origin browser requests. API secrets are never exposed to the client.
  const origin = req.headers?.origin,
    host = req.headers?.host;
  if (origin) {
    try {
      if (new URL(origin).host !== host)
        return send(res, 403, {
          ok: false,
          error: "Cross-origin request denied.",
        });
    } catch {
      return send(res, 403, { ok: false, error: "Invalid origin." });
    }
  }
  const ip = req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  for (const [key, val] of failedAttempts)
    if (val.until < now) failedAttempts.delete(key);
  if ((failedAttempts.get(ip)?.count || 0) >= 12)
    return send(res, 429, {
      ok: false,
      error: "Too many attempts. Wait five minutes.",
    });
  try {
    const cfg = envConfig(),
      body = await readBody(req);
    const result = await handleAction(body, cfg, createGitHub(cfg));
    failedAttempts.delete(ip);
    send(res, 200, result);
  } catch (e) {
    if (e.status === 401) {
      const record = failedAttempts.get(ip) || {
        count: 0,
        until: now + 300000,
      };
      record.count++;
      failedAttempts.set(ip, record);
    }
    send(res, e.status || 500, {
      ok: false,
      error: e.status
        ? e.message
        : "Server error. No success was reported; verify the branch before retrying.",
    });
  }
}
module.exports = {
  handler,
  createGitHub,
  validateIndex,
  planChanges,
  handleAction,
  blobSha,
  checkBase,
  envConfig,
};
