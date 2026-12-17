const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  validateIndex,
  planChanges,
  handleAction,
  blobSha,
  createGitHub,
} = require("../lib/server/github-sync.cjs");
const key = (n) => String(n).padStart(32, "0"),
  sha = (n) => String(n).padStart(40, "0");
const image = (n) => "/data/images/" + sha(n) + ".webp";
const page = (n, images = []) => ({
  id: "p" + n,
  type: "page",
  title: "Page " + n,
  key: key(n),
  rev: sha(n),
  images,
});
const folder = (id, children) => ({
  id,
  type: "folder",
  title: id,
  expanded: true,
  children,
});
const index = (tree, revision = 1) => ({
  format: "vbook-workspace-v3",
  revision: key(revision),
  generation: revision,
  activeNotespaceId: "ns1",
  notespaces: [{ id: "ns1", name: "Notes", treeData: tree }],
});
const cfg = { password: "strong-password-123" };
const tree = [
  folder("parent", [
    folder("sub1", [
      folder("subsub1", [page(1, [image(11), image(12)])]),
      folder("subsub2", [page(2, [image(13)])]),
    ]),
    folder("sub2", [page(3, [image(12)])]),
  ]),
];
test("Cascade delete removes only selected subtree and unused images", () => {
  const old = validateIndex(index(tree));
  const fresh = validateIndex(
    index([folder("parent", [tree[0].children[1]])], 2),
  );
  const diff = planChanges(old, fresh, sha(99));
  const removed = diff.entries.filter((e) => e.sha === null).map((e) => e.path);
  assert.deepEqual(
    removed.sort(),
    [
      "public/data/pages/" + key(1) + "-" + sha(1) + ".json",
      "public/data/pages/" + key(2) + "-" + sha(2) + ".json",
      "public" + image(11),
      "public" + image(13),
    ].sort(),
  );
  assert.equal(diff.deletedPages, 2);
  assert.equal(diff.deletedImages, 2);
  assert.ok(!removed.includes("public" + image(12)));
  assert.ok(!removed.some((p) => p.includes(key(3))));
});
test("Removing an image from a page removes its file and old page version", () => {
  const old = validateIndex(index([page(1, [image(11), image(12)])]));
  const p = page(1, [image(12)]);
  p.rev = sha(4);
  const fresh = validateIndex(index([p], 2));
  const d = planChanges(old, fresh, sha(99));
  assert.equal(d.deletedPages, 1);
  assert.equal(d.deletedImages, 1);
  assert.deepEqual(
    d.entries
      .filter((e) => e.sha === null)
      .map((e) => e.path)
      .sort(),
    [
      "public" + image(11),
      "public/data/pages/" + key(1) + "-" + sha(1) + ".json",
    ].sort(),
  );
});
test("Unchanged files are not uploaded or deleted", () => {
  const m = validateIndex(index(tree));
  assert.deepEqual(
    planChanges(m, m, sha(99)).entries.map((x) => x.path),
    ["public/data/index.json"],
  );
});
test("Invalid password, invalid hash and stale revision refuse writes", async () => {
  let writes = 0;
  const git = {
    head: async () => ({ sha: "head" }),
    oldIndex: async () => index(tree),
    stage: async () => {
      writes++;
    },
    commit: async () => {
      writes++;
    },
  };
  await assert.rejects(
    handleAction({ action: "stage", password: "wrong" }, cfg, git),
    { status: 401 },
  );
  await assert.rejects(
    handleAction(
      { action: "stage", password: cfg.password, sha: sha(1), content: "YQ==" },
      cfg,
      git,
    ),
    { status: 422 },
  );
  await assert.rejects(
    handleAction(
      {
        action: "publish",
        password: cfg.password,
        baseRevision: null,
        indexSha: sha(99),
      },
      cfg,
      git,
    ),
    { status: 409 },
  );
  assert.equal(writes, 0);
});
test("Publish uses one commit and returns exact removal counts", async () => {
  const fresh = index([folder("parent", [tree[0].children[1]])], 2),
    bytes = Buffer.from(JSON.stringify(fresh));
  const h = blobSha(bytes);
  let commits = 0;
  const git = {
    head: async () => ({ sha: "head" }),
    oldIndex: async () => index(tree),
    readBlob: async (s) => {
      assert.equal(s, h);
      return bytes;
    },
    commit: async (head, entries) => {
      commits++;
      assert.equal(head.sha, "head");
      assert.equal(entries.filter((e) => e.sha === null).length, 4);
      return "commit";
    },
  };
  const result = await handleAction(
    {
      action: "publish",
      baseRevision: key(1),
      password: cfg.password,
      indexSha: h,
    },
    cfg,
    git,
  );
  assert.equal(result.ok, true);
  assert.equal(result.deletedImages, 2);
  assert.equal(commits, 1);
});
test("Unknown paths, duplicate page keys, legacy and inline page contents rejected", () => {
  for (const invalid of [
    index([page(1, ["/data/images/../../secret"])]),
    index([page(1), page(1)]),
    { data: tree },
    index([{ ...page(1), blocks: [] }]),
  ])
    assert.throws(() => validateIndex(invalid));
});
test("GitHub tree updates preserve base tree and never force-push", async () => {
  const requests = [];
  const fetcher = async (url, opt) => {
    const body = opt.body ? JSON.parse(opt.body) : null;
    requests.push({ url, method: opt.method, body });
    let data;
    if (url.endsWith("/git/trees")) data = { sha: "next-tree" };
    else if (url.endsWith("/git/commits")) data = { sha: "new-commit" };
    else if (url.endsWith("/git/ref/heads/main"))
      data = { object: { sha: "old-head" } };
    else if (url.endsWith("/git/refs/heads/main"))
      data = { object: { sha: "new-commit" } };
    else throw Error("Unexpected API URL");
    return new Response(JSON.stringify(data), { status: 200 });
  };
  const git = createGitHub(
    { owner: "owner", repo: "repo", branch: "main", token: "token" },
    fetcher,
  );
  const entries = [
    {
      path: "public/data/images/unused.webp",
      mode: "100644",
      type: "blob",
      sha: null,
    },
  ];
  assert.equal(
    await git.commit({ sha: "old-head", treeSha: "old-tree" }, entries),
    "new-commit",
  );
  assert.equal(requests[0].body.base_tree, "old-tree");
  assert.equal(requests[0].body.tree[0].sha, null);
  assert.equal(requests.at(-1).body.force, false);
  assert.deepEqual(requests[1].body.parents, ["old-head"]);
});

test("Legacy index upgrades to generation 1, and outdated generations cannot publish", async () => {
  const legacy = index(tree);
  delete legacy.generation;
  let previous = legacy;
  let commits = 0;
  let bytes;
  const git = {
    head: async () => ({ sha: "head" }),
    oldIndex: async () => previous,
    readBlob: async () => bytes,
    commit: async () => {
      commits++;
      previous = JSON.parse(bytes);
      return "commit";
    },
  };
  async function publish(next) {
    bytes = Buffer.from(JSON.stringify(next));
    return handleAction(
      {
        action: "publish",
        baseRevision: previous.revision,
        password: cfg.password,
        indexSha: blobSha(bytes),
      },
      cfg,
      git,
    );
  }
  const status = await handleAction(
    {
      action: "status",
      password: cfg.password,
      baseRevision: previous.revision,
    },
    cfg,
    git,
  );
  assert.equal(status.generation, 0);
  await publish({ ...index(tree, 2), generation: 1 });
  await assert.rejects(publish({ ...index(tree, 3), generation: 1 }), {
    status: 409,
  });
  assert.equal(commits, 1);
  await publish({ ...index(tree, 3), generation: 2 });
  assert.equal(commits, 2);
});
