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
  await click("#folder-header-actions .hdr-folder-btn");
  await page.locator("#modal-node-input").fill("  sub folder 1  ");
  await page.locator("#node-name-error").waitFor();
  assert.equal(await page.locator("#modal-submit-btn").isDisabled(), true);
  await page.locator("#node-modal .btn-cancel").click();
  await create("folder", "Sub Folder 2");
  await page
    .getByRole("textbox", { name: "Folder name", exact: true })
    .fill("Sub Folder 1");
  await page.locator("#title-name-error").waitFor();
  await page
    .getByRole("textbox", { name: "Folder name", exact: true })
    .press("Enter");
  assert.equal(
    await page
      .getByRole("textbox", { name: "Folder name", exact: true })
      .inputValue(),
    "Sub Folder 2",
  );
  await create("page", "Keep Page");
  await select("Sub Folder 2");
  await click("#folder-header-actions .hdr-page-btn");
  await page.locator("#modal-node-input").fill(" KEEP PAGE ");
  await page.locator("#node-name-error").waitFor();
  assert.equal(await page.locator("#modal-submit-btn").isDisabled(), true);
  await page.locator("#node-modal .btn-cancel").click();
  await create("page", "Other Page");
  await page.locator("#page-title-input").fill("Keep Page");
  await page.locator("#title-name-error").waitFor();
  await page.locator("#page-title-input").press("Enter");
  assert.equal(
    await page.locator("#page-title-input").inputValue(),
    "Other Page",
  );
  await treeRow("Other Page").hover();
  await treeRow("Other Page").getByTitle("Rename", { exact: true }).click();
  await page.locator("#modal-node-input").fill("keep page");
  await page.locator("#node-name-error").waitFor();
  assert.equal(await page.locator("#modal-submit-btn").isDisabled(), true);
  await page.locator("#node-modal .btn-cancel").click();
  await treeRow("Other Page").hover();
  await treeRow("Other Page").getByTitle("Delete", { exact: true }).click();
  await click("#confirm-action-btn");
  await select("Keep Page");
  console.log("Duplicate sibling folder/page creation and renaming protected");
  const centered = await page.locator(".text-note-block").evaluate((el) => {
    const outer = el.getBoundingClientRect(),
      text = el.querySelector(".rich-editor").getBoundingClientRect();
    return (
      Math.abs((outer.top + outer.bottom) / 2 - (text.top + text.bottom) / 2) <
      2
    );
  });
  assert.equal(centered, true, "Note should be centered vertically");
  await page
    .locator('.rich-editor[contenteditable="true"]')
    .fill("Persistent text!");
  await page.locator(".bottom-insert-bar .ins-btn.code").click();
  await page.locator(".vscode-ta").fill("const kept = true;");
  await insertImage(blue, "blue.png");
  await saved();
  const slots = page.locator(".block-slot");
  const order = async () =>
    slots.evaluateAll((els) => els.map((e) => e.dataset.blockId));
  const original = await order();
  const firstNote = slots.first().locator(".rich-editor");
  async function selectWord(editor, word) {
    await editor.evaluate((el, word) => {
      el.focus();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const i = n.textContent.indexOf(word);
        if (i >= 0) {
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + word.length);
          const sel = getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          return;
        }
      }
      throw Error("Missing word " + word);
    }, word);
  }
  async function styleOf(editor, word) {
    return editor.evaluate((el, word) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.textContent.includes(word)) {
          const css = getComputedStyle(n.parentElement);
          let ancestor = n.parentElement,
            bg = "rgba(0, 0, 0, 0)";
          while (ancestor && ancestor !== el) {
            const c = getComputedStyle(ancestor).backgroundColor;
            if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
              bg = c;
              break;
            }
            ancestor = ancestor.parentElement;
          }
          return { color: css.color, background: bg };
        }
      }
      throw Error("Missing word " + word);
    }, word);
  }
  await selectWord(firstNote, "Persistent");
  await page
    .getByRole("button", { name: "Text color: Rose", exact: true })
    .click();
  assert.equal(
    (await styleOf(firstNote, "Persistent")).color,
    "rgb(244, 63, 94)",
  );
  assert.equal((await styleOf(firstNote, "text!")).color, "rgb(226, 232, 240)");
  await selectWord(firstNote, "text!");
  await page
    .getByRole("button", { name: "Text color: Sky", exact: true })
    .click();
  assert.equal(
    (await styleOf(firstNote, "Persistent")).color,
    "rgb(244, 63, 94)",
  );
  assert.equal((await styleOf(firstNote, "text!")).color, "rgb(56, 189, 248)");
  await selectWord(firstNote, "Persistent");
  await page
    .getByRole("button", { name: "Highlight: Yellow", exact: true })
    .click();
  assert.equal(
    (await styleOf(firstNote, "Persistent")).background,
    "rgb(133, 77, 14)",
  );
  assert.equal(
    (await styleOf(firstNote, "text!")).background,
    "rgba(0, 0, 0, 0)",
  );
  await selectWord(firstNote, "text!");
  await page
    .getByRole("button", { name: "Highlight: Green", exact: true })
    .click();
  assert.equal(
    (await styleOf(firstNote, "text!")).background,
    "rgb(6, 95, 70)",
  );
  await selectWord(firstNote, "text!");
  await page
    .getByRole("button", { name: "Remove highlight", exact: true })
    .click();
  assert.equal(
    (await styleOf(firstNote, "text!")).background,
    "rgba(0, 0, 0, 0)",
  );
  assert.equal(
    (await styleOf(firstNote, "Persistent")).background,
    "rgb(133, 77, 14)",
  );
  await selectWord(firstNote, "text!");
  await page.locator("#custom-color-picker").fill("#aabbcc");
  assert.equal((await styleOf(firstNote, "text!")).color, "rgb(170, 187, 204)");
  await selectWord(firstNote, "text!");
  await page
    .getByRole("button", { name: "Text color: Sky", exact: true })
    .click();
  await selectWord(firstNote, "text!");
  await page.locator("#custom-highlight-picker").fill("#123456");
  assert.equal(
    (await styleOf(firstNote, "text!")).background,
    "rgb(18, 52, 86)",
  );
  await selectWord(firstNote, "text!");
  await page
    .getByRole("button", { name: "Remove highlight", exact: true })
    .click();
  assert.equal(
    (await styleOf(firstNote, "text!")).background,
    "rgba(0, 0, 0, 0)",
  );
  console.log(
    "Selected text color, custom palette, separate highlighting and clearing passed",
  );
  await page.screenshot({ path: path.join(output, "inline-formatting.png") });
  await slots.first().locator(".rich-editor").click();
  await page.locator("#toolbar-font-size").click();
  await page.getByRole("menuitemradio", { name: "Large (20px)" }).click();
  assert.equal(
    await slots
      .first()
      .locator(".rich-editor")
      .evaluate((el) => el.style.fontSize),
    "20px",
  );
  await slots.nth(1).locator(".vscode-lang-sel").click();
  await page
    .getByRole("menuitemradio", { name: "JavaScript", exact: true })
    .click();
  assert.match(
    await slots.nth(1).locator(".vscode-lang-sel").textContent(),
    /JavaScript/,
  );
  await slots.nth(1).locator(".vscode-lang-sel").click();
  await page.screenshot({ path: path.join(output, "language-menu.png") });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".styled-dropdown-menu").count(), 0);
  await slots.first().locator(".rich-editor").click();
  await page.locator("#toolbar-font-size").click();
  await page.screenshot({ path: path.join(output, "size-menu.png") });
  await page.keyboard.press("Escape");
  await page.locator("#formatting-toolbar .ins-btn.note").click();
  let reordered = await order();
  const added = reordered[1];
  assert.deepEqual(reordered, [original[0], added, original[1], original[2]]);
  const tempNote = slots.nth(1).locator(".rich-editor");
  await tempNote.fill("Temporary note");
  async function listStyle(label, tag, style) {
    await selectWord(tempNote, "Temporary");
    await page
      .getByRole("button", { name: "List style: List", exact: true })
      .click();
    await page.getByRole("menuitemradio", { name: label, exact: true }).click();
    if (tag)
      assert.equal(
        await tempNote
          .locator(tag)
          .evaluate((el) => getComputedStyle(el).listStyleType),
        style,
      );
    else assert.equal(await tempNote.locator("ul,ol").count(), 0);
  }
  await listStyle("◦ Circle", "ul", "circle");
  await listStyle("▪ Square", "ul", "square");
  await listStyle("1. Numbered", "ol", "decimal");
  await listStyle("a. Lowercase", "ol", "lower-alpha");
  await listStyle("i. Roman", "ol", "lower-roman");
  await listStyle("Remove list", null, null);
  assert.equal(await tempNote.textContent(), "Temporary note");
  console.log("List conversion, style switching and removal passed");
  await tempNote.press("End");
  await tempNote.press("Tab");
  assert.ok(
    (await tempNote.textContent()).replace(/\u00a0/g, " ").endsWith("    "),
  );
  await tempNote.press("Shift+Tab");
  assert.equal(await tempNote.textContent(), "Temporary note");
  async function chooseList(word, label) {
    await selectWord(tempNote, word);
    await page
      .getByRole("button", { name: "List style: List", exact: true })
      .click();
    await page.getByRole("menuitemradio", { name: label, exact: true }).click();
  }
  await tempNote.fill("NGINX");
  await chooseList("NGINX", "◆ Main point");
  const main = tempNote.locator("li[data-vbook-main=true]").first();
  await main.waitFor();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Reverse proxy");
  await page.keyboard.press("Tab");
  assert.equal(
    await main.locator(":scope > ul > li").textContent(),
    "Reverse proxy",
  );
  await chooseList("Reverse proxy", "1. Numbered");
  assert.equal(
    await main.locator(":scope > ol > li").textContent(),
    "Reverse proxy",
  );
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Domain name");
  await chooseList("Domain name", "▪ Square");
  assert.equal(
    await main.locator(":scope > ol > li").textContent(),
    "Reverse proxy",
  );
  assert.equal(
    await main.locator(":scope > ul > li").textContent(),
    "Domain name",
  );
  assert.equal(
    await main
      .locator(":scope > ul")
      .evaluate((el) => getComputedStyle(el).listStyleType),
    "square",
  );
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await tempNote.locator(":scope > ul > li").last().textContent(),
    "Domain name",
  );
  await page.keyboard.press("Tab");
  assert.equal(
    await main.locator(":scope > ol > li").last().textContent(),
    "Domain name",
  );
  await saved();
  await page.reload();
  await main.waitFor();
  assert.equal(await main.locator(":scope > ol > li").count(), 2);
  // Clear the temporary note before testing a separate toggle heading.
  await tempNote.fill("NGINX");
  await chooseList("NGINX", "▸ Toggle main point");
  const disclosure = tempNote.locator("details").first();
  const summary = disclosure.locator("summary").first();
  const body = disclosure.locator("[data-vbook-toggle-body]").first();
  assert.equal(await summary.textContent(), "NGINX");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Reverse proxy");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Domain name");
  assert.equal(await body.locator("li").count(), 2);
  await chooseList("Domain name", "◦ Circle");
  assert.equal(
    await body
      .locator("li")
      .last()
      .evaluate((el) => getComputedStyle(el).listStyleType),
    "circle",
  );
  await summary.click({ position: { x: 50, y: 10 } });
  assert.notEqual(await disclosure.getAttribute("open"), null);
  await summary.click({ position: { x: 6, y: 10 } });
  assert.equal(await disclosure.getAttribute("open"), null);
  assert.ok((await body.textContent()).includes("Domain name"));
  await saved();
  await page.reload();
  await summary.waitFor();
  assert.equal(await disclosure.getAttribute("open"), null);
  await summary.click({ position: { x: 6, y: 10 } });
  assert.notEqual(await disclosure.getAttribute("open"), null);
  assert.ok((await body.textContent()).includes("Reverse proxy"));
  console.log(
    "Tab, mixed nested list styles, toggle editing, collapse and reload passed",
  );

  await slots
    .nth(1)
    .locator(".block-drag-handle")
    .dragTo(slots.nth(2), {
      targetPosition: {
        x: 25,
        y: Math.max(10, (await slots.nth(2).boundingBox()).height - 12),
      },
    });
  assert.deepEqual(await order(), [
    original[0],
    original[1],
    added,
    original[2],
  ]);
  await slots.nth(2).getByTitle("Delete Block").click();
  await page.locator("#confirm-modal .btn-cancel").click();
  assert.deepEqual(await order(), [
    original[0],
    original[1],
    added,
    original[2],
  ]);
  await slots.nth(2).getByTitle("Delete Block").click();
  await click("#confirm-action-btn");
  assert.deepEqual(await order(), original);
  await slots.nth(1).getByTitle("Delete Block").click();
  await page.locator("#confirm-modal .btn-cancel").click();
  assert.deepEqual(await order(), original);
  await slots.nth(1).locator(".vscode-ta").click();
  await page.locator("#formatting-toolbar .ins-btn.code").click();
  const tempCode = slots.nth(2);
  await tempCode.getByTitle("Delete Block").click();
  await click("#confirm-action-btn");
  assert.deepEqual(await order(), original);
  await slots.last().getByTitle("Delete Image").click();
  await page.locator("#confirm-modal .btn-cancel").click();
  assert.deepEqual(await order(), original);
  console.log(
    "Dropdowns, centered text, insert-after-selection, drag reorder and block confirmations passed",
  );
  // Hold a real native drag at both viewport edges; it must continue scrolling.
  await page.locator("#workspace-scroll").evaluate((el) => (el.scrollTop = 0));
  const grip = await slots.first().locator(".block-drag-handle").boundingBox();
  const canvas = await page.locator("#workspace-scroll").boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    grip.x + grip.width / 2 - 10,
    grip.y + grip.height / 2 + 15,
    { steps: 5 },
  );
  await page.mouse.move(
    canvas.x + canvas.width / 2,
    canvas.y + canvas.height - 8,
    { steps: 12 },
  );
  await page.mouse.move(
    canvas.x + canvas.width / 2 + 1,
    canvas.y + canvas.height - 8,
  );
  await page.waitForFunction(
    () => document.getElementById("workspace-scroll").scrollTop > 100,
    {},
    { timeout: 8000 },
  );
  const downScroll = await page
    .locator("#workspace-scroll")
    .evaluate((el) => el.scrollTop);
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + 6, {
    steps: 12,
  });
  await page.mouse.move(canvas.x + canvas.width / 2 + 1, canvas.y + 6);
  await page.waitForFunction(
    (n) =>
      document.getElementById("workspace-scroll").scrollTop <
      Math.max(10, n - 75),
    downScroll,
    { timeout: 8000 },
  );
  await page.waitForFunction(
    () => document.getElementById("workspace-scroll").scrollTop < 5,
    {},
    { timeout: 8000 },
  );
  await page.mouse.up();
  assert.deepEqual(await order(), original);
  console.log("Real drag auto-scroll down and up passed");
  await selectWord(firstNote, "Persistent");
  await page
    .getByRole("button", { name: "List style: List", exact: true })
    .click();
  await page
    .getByRole("menuitemradio", { name: "▪ Square", exact: true })
    .click();
  assert.equal(
    await firstNote
      .locator("ul")
      .evaluate((el) => getComputedStyle(el).listStyleType),
    "square",
  );

  await slots
    .nth(1)
    .locator(".block-drag-handle")
    .dragTo(slots.first(), { targetPosition: { x: 25, y: 8 } });
  assert.deepEqual(await order(), [original[1], original[0], original[2]]);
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
  assert.deepEqual(await order(), [original[1], original[0], original[2]]);
  const reloadedNote = slots.nth(1).locator(".rich-editor");
  assert.equal(
    (await styleOf(reloadedNote, "Persistent")).background,
    "rgb(133, 77, 14)",
  );
  assert.equal(
    (await styleOf(reloadedNote, "Persistent")).color,
    "rgb(244, 63, 94)",
  );
  assert.equal(
    (await styleOf(reloadedNote, "text!")).color,
    "rgb(56, 189, 248)",
  );
  assert.equal(
    await reloadedNote
      .locator("ul")
      .evaluate((el) => getComputedStyle(el).listStyleType),
    "square",
  );
  console.log(
    "Native IndexedDB reload with inline styles, list and drag order passed",
  );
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
  // Native mouse drag transfers the original node object, preserving storage keys.
  async function parentName(name) {
    return treeRow(name).evaluate((el) => {
      const container = el.parentElement.parentElement;
      return container.id === "tree-container"
        ? null
        : container.parentElement.firstElementChild.querySelector(
            ".tree-title-text",
          ).textContent;
    });
  }
  async function dragInto(name, destination) {
    await treeRow(name)
      .locator(".tree-row-left")
      .dragTo(treeRow(destination), {
        targetPosition: { x: 75, y: 12 },
      });
    await saved();
  }
  async function dragToRoot(name) {
    const handle = treeRow(name).locator(".tree-row-left");
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    await page.mouse.move(
      box.x + Math.min(70, box.width / 2),
      box.y + box.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      box.x + Math.min(70, box.width / 2) + 4,
      box.y + box.height / 2 + 12,
      { steps: 5 },
    );
    const rootDrop = page.locator("[data-tree-root-drop]");
    await rootDrop.waitFor();
    const targetBox = await rootDrop.boundingBox();
    await page.mouse.move(
      targetBox.x + targetBox.width / 2,
      targetBox.y + targetBox.height / 2,
      { steps: 8 },
    );
    await page.mouse.move(
      targetBox.x + targetBox.width / 2 + 1,
      targetBox.y + targetBox.height / 2,
    );
    await page.mouse.up();
    await saved();
    assert.equal(await parentName(name), null);
  }
  const beforeTree = remote.notespaces.find(
    (ns) => ns.name === "QA Notespace",
  ).treeData;
  const lookup = (nodes, name) => {
    for (const node of nodes) {
      if (node.title === name) return node;
      if (node.type === "folder") {
        const child = lookup(node.children, name);
        if (child) return child;
      }
    }
  };
  const beforePage = lookup(beforeTree, "Keep Page");
  assert.equal(await parentName("Keep Page"), "Sub Folder 2");
  // Successful move to an initially collapsed folder.
  const generalRow = treeRow("General Notes");
  if (await generalRow.getByTitle("Collapse Folder", { exact: true }).count())
    await generalRow.getByTitle("Collapse Folder", { exact: true }).click();
  await dragInto("Keep Page", "General Notes");
  assert.equal(await parentName("Keep Page"), "General Notes");
  assert.equal(
    await page.locator(".vscode-ta").inputValue(),
    "const kept = true;",
  );
  assert.equal(await page.locator(".img-card img").count(), 1);
  assert.equal(
    await treeRow("Keep Page").getAttribute("data-tree-node-id"),
    beforePage.id,
  );
  await dragToRoot("Keep Page");
  await dragInto("Keep Page", "General Notes");
  assert.equal(await parentName("Keep Page"), "General Notes");
  // Move a folder with both pages intact, then move it back up to root.
  await dragInto("General Notes", "Sub Folder 2");
  assert.equal(await parentName("General Notes"), "Sub Folder 2");
  assert.equal(await parentName("Overview"), "General Notes");
  assert.equal(await parentName("Keep Page"), "General Notes");
  // Prevent a cycle and a drop on a page.
  await dragInto("Sub Folder 2", "General Notes");
  assert.equal(await parentName("Sub Folder 2"), "Parent");
  await dragInto("General Notes", "Keep Page");
  assert.equal(await parentName("General Notes"), "Sub Folder 2");
  await dragToRoot("General Notes");
  // A duplicate page at the destination must be rejected without deleting either.
  await select("Sub Folder 2");
  await create("page", "Overview");
  assert.equal(
    await page
      .locator(".tree-title-text")
      .filter({ hasText: /^Overview$/ })
      .count(),
    2,
  );
  // Root General Notes and Parent have independent locations; identify the new item by active state.
  const activeOverview = page.locator(".tree-row.active-page");
  const duplicateId = await activeOverview.getAttribute("data-tree-node-id");
  await activeOverview
    .locator(".tree-row-left")
    .dragTo(treeRow("General Notes"), { targetPosition: { x: 75, y: 12 } });
  assert.equal(
    await page.locator('[data-tree-node-id="' + duplicateId + '"]').count(),
    1,
  );
  assert.equal(
    await page
      .locator('[data-tree-node-id="' + duplicateId + '"]')
      .evaluate(
        (el) =>
          el.parentElement.parentElement.parentElement.firstElementChild.querySelector(
            ".tree-title-text",
          ).textContent,
      ),
    "Sub Folder 2",
  );
  await page
    .locator('[data-tree-node-id="' + duplicateId + '"]')
    .getByTitle("Delete", { exact: true })
    .click();
  await click("#confirm-action-btn");
  await select("Keep Page");
  await saved();
  await page.reload();
  await saved();
  assert.equal(await parentName("Keep Page"), "General Notes");
  assert.equal(await parentName("General Notes"), null);
  await page.locator(".vscode-ta").waitFor();
  assert.equal(await page.locator(".img-card img").count(), 1);
  console.log(
    "Sidebar drag moves, root, nested folder, duplicate/cycle guards and reload passed",
  );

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
  const afterTree = remote.notespaces.find(
    (ns) => ns.name === "QA Notespace",
  ).treeData;
  const afterPage = lookup(afterTree, "Keep Page");
  assert.equal(afterPage.id, beforePage.id);
  assert.equal(afterPage.key, beforePage.key);
  assert.equal(afterPage.rev, beforePage.rev);
  assert.deepEqual(afterPage.images, beforePage.images);
  assert.ok(
    lookup(afterTree, "General Notes").children.some(
      (n) => n.id === beforePage.id,
    ),
  );
  assert.ok(!commits[1].some((entry) => entry.path.includes(beforePage.key)));
  console.log(
    "Move synced as metadata only; page blob and image references unchanged",
  );

  await select("Keep Page");
  await page.locator(".img-card").getByTitle("Delete Image").click();
  await click("#confirm-action-btn");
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
  const allNodes = (nodes) =>
    nodes.flatMap((n) => (n.type === "folder" ? allNodes(n.children) : [n]));
  const exportedNote = allNodes(payload.data)
    .find((n) => n.title === "Keep Page")
    ?.blocks.find((b) => b.type === "text");
  assert.ok(exportedNote);
  assert.equal(
    await page.evaluate((html) => {
      const template = document.createElement("template");
      template.innerHTML = html;
      return template.content.textContent;
    }, exportedNote.content),
    "Persistent text!",
  );
  assert.match(exportedNote.content, /background-color:rgb\(133, 77, 14\)/);
  assert.match(exportedNote.content, /list-style-type:square/);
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
  const freshNote = fp.locator(".rich-editor[contenteditable=true]");
  assert.equal(
    (await styleOf(freshNote, "Persistent")).background,
    "rgb(133, 77, 14)",
  );
  assert.equal((await styleOf(freshNote, "text!")).color, "rgb(56, 189, 248)");
  assert.equal(
    await freshNote
      .locator("ul")
      .evaluate((el) => getComputedStyle(el).listStyleType),
    "square",
  );
  console.log(
    "Fresh browser lazy load, rich text GitHub roundtrip and legacy URL passed",
  );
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
