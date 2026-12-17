const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { handleAction } = require("../lib/server/github-sync.cjs");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const output = fs.mkdtempSync(path.join(os.tmpdir(), "vbook-e2e-"));
const origin = "http://127.0.0.1:" + (process.env.VBOOK_TEST_PORT || "3010");
let server, browser;
(async () => {
  server = spawn(
    process.execPath,
    [
      require.resolve("next/dist/bin/next"),
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      process.env.VBOOK_TEST_PORT || "3010",
    ],
    { stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } },
  );
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    if (i === 59) throw Error("Test server did not start");
    await new Promise((r) => setTimeout(r, 500));
  }
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH
      ? {
          executablePath: process.env.CHROMIUM_PATH,
          args: process.env.CHROMIUM_ARGS
            ? JSON.parse(process.env.CHROMIUM_ARGS)
            : [
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--single-process",
                "--no-zygote",
              ],
        }
      : {}),
  });
  const ctx = await browser.newContext({
    viewport: { width: 1365, height: 900 },
    acceptDownloads: true,
  });
  const page = await ctx.newPage(),
    errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error("PAGEERROR", e.message);
  });
  let remote = null;
  const blobs = new Map(),
    files = new Map(),
    commits = [];
  const git = {
    head: async () => ({ sha: "head", treeSha: "tree" }),
    oldIndex: async () => remote,
    stage: async (bytes, sha) => blobs.set(sha, bytes),
    readBlob: async (sha) => blobs.get(sha),
    commit: async (h, entries) => {
      for (const e of entries) {
        if (e.sha === null) files.delete(e.path);
        else {
          assert.ok(blobs.has(e.sha), "Missing staged file " + e.path);
          files.set(e.path, e.sha);
        }
      }
      remote = JSON.parse(blobs.get(files.get("public/data/index.json")));
      commits.push(entries);
      return "commit-" + commits.length;
    },
  };
  async function attach(c) {
    await c.route("**/api/github-sync", async (r) => {
      try {
        const result = await handleAction(
          r.request().postDataJSON(),
          { password: "test-password-123" },
          git,
        );
        await r.fulfill({ status: 200, json: result });
      } catch (e) {
        await r.fulfill({
          status: e.status || 500,
          json: { ok: false, error: e.message },
        });
      }
    });
    await c.route("**/data/**", async (r) => {
      const path = "public" + new URL(r.request().url()).pathname,
        sha = files.get(path);
      if (!sha) return r.fulfill({ status: 404, body: "Not found" });
      await r.fulfill({
        status: 200,
        body: blobs.get(sha),
        contentType: path.endsWith(".json")
          ? "application/json"
          : path.endsWith(".webp")
            ? "image/webp"
            : "image/png",
      });
    });
  }
  await attach(ctx);
  const saved = async (p = page) =>
    await p.waitForFunction(
      () => document.querySelector("#storage-status")?.textContent === "Saved",
    );
  await page.goto(origin + "/");
  await saved();
  await page.screenshot({ path: path.join(output, "root.png") });
  console.log("Root screen captured");
  const click = async (sel) => page.locator(sel).click();
  const root = async () => page.locator("#breadcrumbs button").first().click();
  const create = async (kind, name) => {
    const selector =
      kind === "folder"
        ? "#folder-header-actions .hdr-folder-btn"
        : "#folder-header-actions .hdr-page-btn";
    await click(selector);
    await page.locator("#modal-node-input").fill(name);
    await click("#modal-submit-btn");
    await saved();
  };
  const treeRow = (name) =>
    page
      .locator(".tree-row")
      .filter({
        has: page.locator(".tree-title-text", {
          hasText: new RegExp("^" + name + "$"),
        }),
      })
      .first();
  const select = async (name) => {
    await treeRow(name).locator(".tree-row-left").click();
    await saved();
  };
  await click(".btn-new-notespace");
  await page.locator("#ns-modal-input").fill("QA Notespace");
  await click("#ns-modal-confirm");
  await saved();
  await root();
  await create("folder", "Parent");
  await create("folder", "Sub Folder 1");
  await create("folder", "Sub Sub Folder 1");
  await create("page", "Delete Page 1");
  await page
    .locator('.rich-editor[contenteditable="true"]')
    .fill("Delete this note");
  const png = async (color) =>
    Buffer.from(
      await page.evaluate((c) => {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const context = canvas.getContext("2d");
        context.fillStyle = c;
        context.fillRect(0, 0, 24, 24);
        return canvas.toDataURL("image/png").split(",")[1];
      }, color),
      "base64",
    );
  const red = await png("#ff0000"),
    blue = await png("#0000ff");
  async function insertImage(buffer, name) {
    await page.locator(".bottom-insert-bar .ins-btn.img").click();
    await page
      .locator(".img-dropzone input")
      .last()
      .setInputFiles({ name, mimeType: "image/png", buffer });
    await page.locator(".img-card img").last().waitFor();
    await saved();
  }
  await insertImage(red, "red.png");
  await select("Sub Folder 1");
  await create("folder", "Sub Sub Folder 2");
  await create("page", "Delete Page 2");
  await insertImage(blue, "blue.png");
  await select("Parent");
  await create("folder", "Sub Folder 2");
  await create("page", "Keep Page");
  await page
    .locator('.rich-editor[contenteditable="true"]')
    .fill("Persistent text!");
  await page.locator(".bottom-insert-bar .ins-btn.code").click();
  await page.locator(".vscode-ta").fill("const kept = true;");
  await insertImage(blue, "blue.png");
  await saved();
  await page.screenshot({ path: path.join(output, "editor.png") });
  console.log("Created nested tree and edits");
  await page.reload();
  await saved();
  await page.locator(".vscode-ta").waitFor();
  assert.equal(
    await page.locator(".vscode-ta").inputValue(),
    "const kept = true;",
  );
  assert.equal(
    await page.locator('.rich-editor[contenteditable="true"]').textContent(),
    "Persistent text!",
  );
  assert.equal(await page.locator(".img-card img").count(), 1);
  console.log("Native IndexedDB reload passed");
  async function sync(p = page) {
    await p.locator("#topbar-github-sync-btn").click();
    await p.locator("#gh-admin-password-input").fill("test-password-123");
    await p.locator(".gh-execute-btn").click();
    await p
      .locator(".gh-step-row.done")
      .filter({ hasText: "4. Publish index and commit" })
      .waitFor({ timeout: 45000 });
    await p.locator(".gh-back-btn").click();
    await saved(p);
  }
  await sync();
  assert.equal(commits.length, 1);
  assert.equal(
    [...files.keys()].filter((x) => x.includes("/images/")).length,
    2,
  );
  console.log("Initial sync passed", files.size);
  const row = treeRow("Sub Folder 1");
  await row.hover();
  await row.getByTitle("Delete", { exact: true }).click();
  await click("#confirm-action-btn");
  await saved();
  assert.equal(await treeRow("Sub Folder 1").count(), 0);
  assert.equal(await treeRow("Sub Folder 2").count(), 1);
  await sync();
  assert.equal(commits.length, 2);
  assert.equal(
    [...files.keys()].filter((x) => x.includes("/images/")).length,
    1,
  );
  console.log("Cascade sync passed, sibling/shared image preserved");
  await select("Keep Page");
  await page.locator(".img-card").getByTitle("Delete Image").click();
  await saved();
  await sync();
  assert.equal(commits.length, 3);
  assert.equal(
    [...files.keys()].filter((x) => x.includes("/images/")).length,
    0,
  );
  const localImages = await page.evaluate(
    () =>
      new Promise((ok, no) => {
        const r = indexedDB.open("vbook-workspace-v3", 1);
        r.onsuccess = () => {
          const db = r.result,
            t = db.transaction("images"),
            q = t.objectStore("images").getAllKeys();
          q.onsuccess = () => {
            ok(q.result.length);
            db.close();
          };
          q.onerror = no;
        };
        r.onerror = no;
      }),
  );
  assert.equal(localImages, 0);
  console.log("Image deletion and local blob cleanup passed");
  const downloadPromise = page.waitForEvent("download");
  await page.getByTitle("Export Active Notespace as JSON").click();
  const download = await downloadPromise;
  await download.saveAs(path.join(output, "export.json"));
  const payload = JSON.parse(
    require("fs").readFileSync(path.join(output, "export.json"), "utf8"),
  );
  assert.ok(JSON.stringify(payload).includes("Persistent text!"));
  assert.ok(!JSON.stringify(payload).includes("Delete Page 1"));
  const fresh = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  await attach(fresh);
  const fp = await fresh.newPage();
  fp.on("pageerror", (e) => errors.push(e.message));
  await fp.goto(origin + "/devreview.html");
  await saved(fp);
  await fp.locator(".vscode-ta").waitFor();
  assert.equal(
    await fp.locator(".vscode-ta").inputValue(),
    "const kept = true;",
  );
  console.log("Fresh browser lazy load + legacy URL passed");
  // A has a cached formerly published page; B publishes a newer version.
  async function createRootFolder(p, name) {
    await p.locator("#breadcrumbs button").first().click();
    await p.locator("#folder-header-actions .hdr-folder-btn").click();
    await p.locator("#modal-node-input").fill(name);
    await p.locator("#modal-submit-btn").click();
    await saved(p);
  }
  await fp.locator(".vscode-ta").fill("const kept = 2;");
  await saved(fp);
  await createRootFolder(fp, "Remote folder");
  await sync(fp);
  assert.equal(commits.length, 4);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await treeRow("Remote folder").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".vscode-ta")?.value === "const kept = 2;",
  );
  console.log("Existing browser pulled newer folder and cached page");
  // Metadata-only local changes must not be overwritten.
  await createRootFolder(page, "Unsynced local folder");
  await createRootFolder(fp, "Next remote folder");
  await sync(fp);
  assert.equal(commits.length, 5);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .getByText(
      "GitHub has newer notes. Local changes are protected; export a backup before reconciling.",
      { exact: true },
    )
    .waitFor();
  assert.equal(await treeRow("Unsynced local folder").count(), 1);
  assert.equal(await treeRow("Next remote folder").count(), 0);
  console.log("Unsynced metadata conflict protected");
  assert.deepEqual(errors, []);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(output, "mobile.png") });
  await fresh.close();
  await ctx.close();
  console.log("BROWSER SMOKE PASSED; screenshots:", output);
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    server?.kill();
  });
