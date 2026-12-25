// Test-only generated keys. No live GitHub, Vercel or administrator credentials.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, webcrypto } = require("node:crypto");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const oldLoader = require.extensions[".ts"];
require.extensions[".ts"] = (mod, filename) =>
  mod._compile(
    ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    filename,
  );
const {
  encryptProblemTree,
  decryptProblemTree,
  emptyProblemTree,
  validTree,
  branchIds,
  categoryOf,
  pathTo,
} = require("../lib/workspace/problem-tree.ts");
const { WorkspaceController } = require("../lib/workspace/controller.ts");
const { fingerprint, preparePull } = require("../lib/workspace/pull.ts");
const { publishWorkspace } = require("../lib/workspace/sync.ts");
const { emptySelfManage } = require("../lib/workspace/self-manage.ts");
const { isSelfManage } = require("../lib/workspace/self-manage-schema.cjs");
const { handleAction, blobSha } = require("../lib/server/github-sync.cjs");
require.extensions[".ts"] = oldLoader;
const password = "fake-test-admin-password";
const keyHex = randomBytes(32).toString("hex");
const cfg = { password, problemTreeKey: keyHex };
const importKey = (hex = keyHex) =>
  webcrypto.subtle.importKey("raw", Buffer.from(hex, "hex"), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
const data = {
  version: 1,
  nodes: [
    { id: "cat", parentId: null, kind: "category", title: "PRIVATE CATEGORY" },
    {
      id: "p1",
      parentId: "cat",
      kind: "problem",
      title: "Private problem",
      priority: "high",
      status: "open",
      notes: "សម្ងាត់",
      solution: "Private solution",
    },
    {
      id: "p2",
      parentId: "p1",
      kind: "problem",
      title: "Nested problem",
      priority: "urgent",
      status: "resolved",
      notes: "",
      solution: "",
    },
  ],
};
const notespaces = [
  {
    id: "ns",
    name: "Notes",
    isDefault: true,
    treeData: [],
    activeNodeId: null,
    updatedAt: "2026-12-25",
  },
];
test("Server requires existing admin password and configured independent key", async () => {
  await assert.rejects(
    handleAction({ action: "problem-tree-key", password: "wrong" }, cfg, {}),
    (e) => e.status === 401,
  );
  await assert.rejects(
    handleAction({ action: "problem-tree-key", password }, { password }, {}),
    (e) => e.status === 503,
  );
  const reply = await handleAction(
    { action: "problem-tree-key", password },
    cfg,
    {},
  );
  assert.equal(reply.key, Buffer.from(keyHex, "hex").toString("base64"));
  assert.equal(reply.ok, true);
});
test("AES-GCM roundtrip, unique IV, no plaintext, wrong key and tamper fail closed", async () => {
  const key = await importKey(),
    a = await encryptProblemTree(data, key),
    b = await encryptProblemTree(data, key);
  assert.notEqual(a.iv, b.iv);
  assert.equal(key.extractable, false);
  assert.deepEqual(await decryptProblemTree(a, key), data);
  assert.equal(JSON.stringify(a).includes("Private"), false);
  assert.equal(JSON.stringify(a).includes("សម្ងាត់"), false);
  await assert.rejects(
    decryptProblemTree(a, await importKey(randomBytes(32).toString("hex"))),
    /Unable to decrypt/,
  );
  const tampered = Buffer.from(a.ciphertext, "base64");
  tampered[0] ^= 1;
  await assert.rejects(
    decryptProblemTree({ ...a, ciphertext: tampered.toString("base64") }, key),
    /Unable to decrypt/,
  );
  assert.equal(isSelfManage({ ...emptySelfManage(), problemTree: a }), true);
  assert.equal(
    isSelfManage({ ...emptySelfManage(), problemTree: data }),
    false,
  );
  assert.equal(
    isSelfManage({
      ...emptySelfManage(),
      problemTree: { ...a, notes: "plaintext" },
    }),
    false,
  );
});
test("Hierarchy supports nested problems, prevents cycles and invalid parents", () => {
  assert.ok(validTree(data));
  assert.ok(validTree(emptyProblemTree()));
  assert.equal(
    validTree({
      ...data,
      nodes: [...data.nodes, { ...data.nodes[1], parentId: "cat" }],
    }),
    false,
  );
  const bad = structuredClone(data);
  bad.nodes[1].parentId = "p2";
  assert.equal(validTree(bad), false);
  const missing = structuredClone(data);
  missing.nodes[1].parentId = "unknown";
  assert.equal(validTree(missing), false);
  assert.deepEqual([...branchIds(data, "p1")], ["p1", "p2"]);
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  assert.equal(categoryOf(data.nodes[2], byId), "cat");
  assert.equal(
    pathTo(data.nodes[2], byId),
    "PRIVATE CATEGORY / Private problem / Nested problem",
  );
});
test("Controller stores ciphertext only, preserves on older import and rejects stale edits", async () => {
  const c = new WorkspaceController();
  c.ready = true;
  c.showToast = () => {};
  let stored;
  c.storage.queueMeta = (meta) => (stored = structuredClone(meta));
  const a = await encryptProblemTree(data, await importKey());
  assert.equal(c.saveProblemTreeEnvelope(a, undefined), true);
  assert.deepEqual(stored.selfManage.problemTree, a);
  assert.equal(JSON.stringify(stored).includes("Private problem"), false);
  assert.equal(c.saveProblemTreeEnvelope(a, undefined), false);
  assert.equal(c.updateSelfManage(emptySelfManage()), true);
  assert.deepEqual(stored.selfManage.problemTree, a);
  assert.equal(
    c.saveTask({ title: "Other task", deadline: "2026-12-28", groupId: null }),
    true,
  );
  assert.deepEqual(stored.selfManage.problemTree, a);
});
test("Revision fingerprint sees only ciphertext; Sync/Pull preserve the envelope; old client can't remove it", async () => {
  const encrypted = await encryptProblemTree(data, await importKey()),
    selfManage = { ...emptySelfManage(), problemTree: encrypted };
  assert.notEqual(
    await fingerprint(notespaces, emptySelfManage()),
    await fingerprint(notespaces, selfManage),
  );
  let remote = null;
  const blobs = new Map();
  const git = {
    head: async () => ({ sha: "fake" }),
    oldIndex: async () => remote,
    stage: async (bytes, sha) => blobs.set(sha, bytes),
    readBlob: async (sha) => blobs.get(sha),
    commit: async (_, entries) => {
      remote = JSON.parse(
        blobs.get(entries.find((x) => x.path === "public/data/index.json").sha),
      );
      return "fake-commit";
    },
  };
  const original = global.fetch;
  global.fetch = async (_, opts) => {
    try {
      return Response.json(await handleAction(JSON.parse(opts.body), cfg, git));
    } catch (e) {
      return Response.json(
        { ok: false, error: e.message },
        { status: e.status || 500 },
      );
    }
  };
  try {
    const result = await publishWorkspace({
      notespaces,
      selfManage,
      activeNotespaceId: "ns",
      baseRevision: null,
      dirtyKeys: new Set(),
      readPage: async () => [],
      password,
      progress: () => {},
    });
    assert.deepEqual(result.index.selfManage.problemTree, encrypted);
    assert.deepEqual(remote.selfManage.problemTree, encrypted);
    assert.equal(JSON.stringify(remote).includes("Private problem"), false);
    const pull = await preparePull(remote, notespaces, "ns");
    assert.deepEqual(pull.meta.selfManage.problemTree, encrypted);
    const old = {
      ...remote,
      revision: "f".repeat(32),
      generation: remote.generation + 1,
      selfManage: emptySelfManage(),
    };
    const bytes = Buffer.from(JSON.stringify(old)),
      indexSha = blobSha(bytes);
    blobs.set(indexSha, bytes);
    await assert.rejects(
      handleAction(
        {
          action: "publish",
          baseRevision: remote.revision,
          indexSha,
          password,
        },
        cfg,
        git,
      ),
      (e) => e.status === 409 && /Problem Tree/.test(e.message),
    );
  } finally {
    global.fetch = original;
  }
});
