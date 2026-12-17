import { rangeInEditor, type ListStyle } from "./rich-text";

type Marker = Exclude<ListStyle, "none" | "toggle" | "indent" | "outdent">;
type List = HTMLUListElement | HTMLOListElement;
const isList = (node: Node | null | undefined): node is List =>
  node instanceof HTMLElement &&
  (node.tagName === "UL" || node.tagName === "OL");
const isItem = (node: Node | null | undefined): node is HTMLLIElement =>
  node instanceof HTMLElement && node.tagName === "LI";
const elementOf = (node: Node) =>
  node instanceof Element ? node : node.parentElement;
const closestItem = (node: Node) => {
  const el = elementOf(node),
    item = el?.closest<HTMLLIElement>("li") || null;
  const body = el?.closest("[data-vbook-toggle-body]");
  // A plain paragraph inside a toggle body must never select its outer wrapper LI.
  return body && item && !body.contains(item) ? null : item;
};
const itemsOf = (list: List) => Array.from(list.children).filter(isItem);
const hasLegacyChildren = (list: List) =>
  Array.from(list.childNodes).some(
    (node) =>
      !isItem(node) &&
      node.nodeType !== Node.COMMENT_NODE &&
      (node.nodeType !== Node.TEXT_NODE || !!node.textContent?.trim()),
  );
const directLists = (item: HTMLLIElement) =>
  Array.from(item.children).filter(isList);
const ordered = (style: Marker) =>
  !["disc", "circle", "square", "main"].includes(style);
const markerOf = (style: Marker) => (style === "main" ? "disc" : style);

function setCaret(node: Node, end = false) {
  const selection = window.getSelection();
  if (!selection) return;
  const r = document.createRange();
  r.selectNodeContents(node);
  r.collapse(!end);
  selection.removeAllRanges();
  selection.addRange(r);
}
function bookmark(editor: HTMLElement, range: Range) {
  const { startContainer, endContainer, startOffset, endOffset, collapsed } =
    range;
  return (fallback: Node) => {
    const selection = window.getSelection();
    if (!selection) return;
    if (editor.contains(startContainer) && editor.contains(endContainer)) {
      try {
        const r = document.createRange();
        r.setStart(startContainer, startOffset);
        r.setEnd(endContainer, endOffset);
        selection.removeAllRanges();
        selection.addRange(r);
        return;
      } catch {}
    }
    if (editor.contains(fallback)) setCaret(fallback, collapsed);
  };
}

/** Select items by their own text, not by the nested descendants of their parent LI. */
export function selectedListItems(
  editor: HTMLElement,
  range: Range,
): HTMLLIElement[] {
  if (range.collapsed) {
    const item = closestItem(range.startContainer);
    return item && editor.contains(item) && isList(item.parentElement)
      ? [item]
      : [];
  }
  const result = new Set<HTMLLIElement>();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    if (
      node === range.startContainer &&
      range.startOffset >= (node.textContent?.length || 0)
    )
      continue;
    if (node === range.endContainer && range.endOffset === 0) continue;
    const item = closestItem(node);
    if (item && isList(item.parentElement)) result.add(item);
  }
  // Include empty items when a selection begins or ends there.
  for (const node of [range.startContainer, range.endContainer]) {
    const item = closestItem(node);
    if (item && isList(item.parentElement) && !item.textContent?.trim())
      result.add(item);
  }
  return Array.from(editor.querySelectorAll<HTMLLIElement>("li")).filter(
    (item) => result.has(item),
  );
}

function makeList(tag: "ul" | "ol", marker?: string): List {
  const list = document.createElement(tag);
  if (marker) list.style.listStyleType = marker;
  return list;
}
function listStarts(list: List) {
  let n = list.tagName === "OL" ? (list as HTMLOListElement).start : 1;
  return itemsOf(list).map((item) => {
    if (item.hasAttribute("value")) n = item.value;
    return n++;
  });
}
function cloneList(list: List, start: number): List {
  const copy = list.cloneNode(false) as List;
  if (copy.tagName === "OL") (copy as HTMLOListElement).start = start;
  return copy;
}
function itemMarker(item: HTMLLIElement, style: Marker) {
  item.style.listStyleType = markerOf(style);
  if (style === "main") item.setAttribute("data-vbook-main", "true");
  else item.removeAttribute("data-vbook-main");
}
function groups(items: HTMLLIElement[]) {
  const map = new Map<List, Set<HTMLLIElement>>();
  for (const item of items)
    if (isList(item.parentElement)) {
      const list = item.parentElement;
      if (!map.has(list)) map.set(list, new Set());
      map.get(list)!.add(item);
    }
  // Handle child lists before their parents.
  return Array.from(map.entries()).reverse();
}

/** Different marker styles at the same level affect only selected items.
 * Split a UL/OL only when its semantic list type is changed. */
function applyItems(items: HTMLLIElement[], style: Marker) {
  const tag = ordered(style) ? "OL" : "UL",
    marker = markerOf(style);
  for (const [list, chosen] of groups(items)) {
    const direct = itemsOf(list);
    if (list.tagName === tag) {
      if (direct.every((item) => chosen.has(item)))
        list.style.listStyleType = marker;
      for (const item of chosen) itemMarker(item, style);
      continue;
    }
    // Native Chrome can create old malformed lists with direct nested UL/OL children.
    // Change markers in place in that case, instead of discarding any legacy nodes.
    if (hasLegacyChildren(list)) {
      for (const item of chosen) itemMarker(item, style);
      continue;
    }
    // Keep original list segments and numbering; preserve existing LI contents and child lists.
    const starts = listStarts(list);
    let run: List | null = null,
      wasSelected: boolean | null = null;
    for (const [i, item] of direct.entries()) {
      const selected = chosen.has(item);
      if (!run || selected !== wasSelected) {
        run = selected
          ? makeList(tag === "OL" ? "ol" : "ul", marker)
          : cloneList(list, starts[i]);
        list.before(run);
        wasSelected = selected;
      }
      if (selected) {
        itemMarker(item, style);
        item.removeAttribute("value");
      }
      run.append(item);
    }
    list.remove();
  }
}

/** Remove only selected list markers, retaining all content and child lists. */
function removeItems(items: HTMLLIElement[], editor: HTMLElement) {
  const range = rangeInEditor(editor);
  const restore = range ? bookmark(editor, range) : null;
  let fallback: Node = editor;
  for (const [list, chosen] of groups(items)) {
    const direct = itemsOf(list),
      starts = listStarts(list);
    if (hasLegacyChildren(list)) {
      // Preserve all legacy children. Hide the selected marker only.
      for (const item of chosen) {
        item.removeAttribute("data-vbook-main");
        item.style.listStyleType = "none";
      }
      continue;
    }
    let run: List | null = null;
    for (const [i, item] of direct.entries()) {
      if (!chosen.has(item)) {
        if (!run) {
          run = cloneList(list, starts[i]);
          list.before(run);
        }
        run.append(item);
      } else {
        run = null;
        const line = document.createElement("div");
        const children = directLists(item);
        for (const node of Array.from(item.childNodes))
          if (!children.includes(node as List)) line.append(node);
        if (!line.childNodes.length) line.append(document.createElement("br"));
        list.before(line, ...children);
        fallback = line;
        item.remove();
      }
    }
    list.remove();
  }
  restore?.(fallback);
}
function resetInheritedMarker(item: HTMLLIElement) {
  item.removeAttribute("data-vbook-main");
  item.removeAttribute("value");
  item.style.removeProperty("list-style-type");
}
function defaultChildMarker(list: List, owner: HTMLLIElement) {
  let depth = 1;
  for (
    let p = list.parentElement?.closest("li");
    p;
    p = p.parentElement?.closest("li")
  )
    depth++;
  if (owner.hasAttribute("data-vbook-main") && list.tagName === "UL")
    return "disc";
  const styles =
    list.tagName === "OL"
      ? ["decimal", "lower-alpha", "lower-roman"]
      : ["disc", "circle", "square"];
  return styles[depth % styles.length];
}

/** Tab moves items into a real child list; Shift+Tab promotes them one level. */
export function indentItems(editor: HTMLElement, backwards: boolean): boolean {
  const range = rangeInEditor(editor);
  if (!range) return false;
  const items = selectedListItems(editor, range);
  if (!items.length) return false;
  const parent = items[0].parentElement;
  // Only contiguous sibling groups can be moved as one unit.
  if (!isList(parent) || items.some((item) => item.parentElement !== parent))
    return true;
  const direct = itemsOf(parent);
  const first = direct.indexOf(items[0]),
    last = direct.indexOf(items[items.length - 1]);
  if (last - first + 1 !== items.length) return true;
  const restore = bookmark(editor, range);
  if (!backwards) {
    const previous = direct[first - 1];
    if (!previous) return true;
    const disclosure = Array.from(previous.children).find(
      (el): el is HTMLDetailsElement => el instanceof HTMLDetailsElement,
    );
    const childHost = disclosure
      ? toggleBody(disclosure) || previous
      : previous;
    if (disclosure) disclosure.open = true;
    let nested = Array.from(childHost.children).filter(isList).at(-1);
    // Continue an existing child list; otherwise assign a distinct marker for this level.
    if (!nested) {
      nested = makeList(
        parent.tagName === "OL" ? "ol" : "ul",
        defaultChildMarker(parent, previous),
      );
      childHost.append(nested);
    }
    // Replace an unused placeholder when adding the first subpoint of a toggle.
    if (disclosure && itemsOf(nested).length === 1) {
      const placeholder = itemsOf(nested)[0];
      if (
        !placeholder.textContent?.trim() &&
        Array.from(placeholder.children).every((el) => el.tagName === "BR")
      )
        placeholder.remove();
    }
    for (const item of items) {
      resetInheritedMarker(item);
      nested.append(item);
    }
  } else {
    const body = parent.parentElement;
    const disclosure =
      body?.hasAttribute("data-vbook-toggle-body") &&
      body.parentElement instanceof HTMLDetailsElement
        ? body.parentElement
        : null;
    const owner = disclosure ? disclosure.parentElement : body;
    const outer = owner?.parentElement;
    if (!isItem(owner) || !isList(outer)) {
      removeItems(items, editor);
      return true;
    }
    // Preserve the visual order of the items that used to follow this selection.
    const tail = direct.slice(last + 1);
    if (tail.length) {
      const child = cloneList(parent, listStarts(parent)[last + 1] || 1);
      for (const item of tail) child.append(item);
      items[items.length - 1].append(child);
    }
    for (const item of items) resetInheritedMarker(item);
    owner.after(...items);
    if (!itemsOf(parent).length && !hasLegacyChildren(parent)) parent.remove();
    if (disclosure && body && !body.childNodes.length)
      body.append(makeEmptyBullets());
  }
  restore(items[0]);
  return true;
}

function toggleBody(details: HTMLDetailsElement) {
  return Array.from(details.children).find((el) =>
    el.hasAttribute("data-vbook-toggle-body"),
  ) as HTMLElement | undefined;
}
function summaryOf(node: Node) {
  return elementOf(node)?.closest<HTMLElement>("summary") || null;
}
function enterToggle(summary: HTMLElement) {
  const details = summary.parentElement;
  if (!(details instanceof HTMLDetailsElement)) return false;
  details.open = true;
  const body = toggleBody(details);
  if (body) {
    if (!body.childNodes.length) body.append(makeEmptyBullets());
    const first = body.querySelector("li") || body.firstElementChild || body;
    setCaret(first);
  }
  return true;
}
function makeEmptyBullets() {
  const ul = makeList("ul", "disc"),
    li = document.createElement("li");
  li.append(document.createElement("br"));
  ul.append(li);
  return ul;
}
const lineTags = new Set([
  "DIV",
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "UL",
  "OL",
  "DETAILS",
  "PRE",
  "TABLE",
  "HR",
  "BR",
]);
function isBoundary(node: Node) {
  return node instanceof HTMLElement && lineTags.has(node.tagName);
}

/** Convert the current paragraph or list item to a toggle without deleting its contents. */
export function insertToggle(editor: HTMLElement): boolean {
  let range = rangeInEditor(editor);
  if (!range) return false;
  const existingSummary = summaryOf(range.startContainer);
  if (existingSummary && editor.contains(existingSummary))
    return enterToggle(existingSummary);
  // Refuse multi-line selections rather than silently move unrelated paragraphs.
  if (!range.collapsed && range.toString().includes("\n")) return false;
  const details = document.createElement("details");
  details.open = true;
  const summary = document.createElement("summary"),
    body = document.createElement("div");
  body.setAttribute("data-vbook-toggle-body", "true");
  details.append(summary, body);
  const item = closestItem(range.startContainer);
  if (item && editor.contains(item) && isList(item.parentElement)) {
    // Move only this item's own content; existing child lists become the expanded subpoints.
    for (const node of Array.from(item.childNodes)) {
      if (isList(node)) body.append(node);
      else summary.append(node);
    }
    resetInheritedMarker(item);
    item.setAttribute("data-vbook-toggle-item", "true");
    item.append(details);
  } else {
    let host =
      elementOf(range.startContainer)?.closest<HTMLElement>(
        "[data-vbook-toggle-body]",
      ) || editor;
    if (!editor.contains(host)) host = editor;
    let direct: Node = range.startContainer;
    while (direct !== host && direct.parentNode && direct.parentNode !== host)
      direct = direct.parentNode;
    if (direct === host)
      direct =
        host.childNodes[range.startOffset] ||
        host.childNodes[range.startOffset - 1] ||
        host;
    if (
      direct !== host &&
      direct.parentNode === host &&
      direct instanceof HTMLElement &&
      ["DIV", "P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"].includes(
        direct.tagName,
      )
    ) {
      direct.before(details);
      for (const node of Array.from(direct.childNodes)) summary.append(node);
      direct.remove();
    } else if (
      direct !== host &&
      direct.parentNode === host &&
      !isBoundary(direct)
    ) {
      // A first line can be bare text/inline spans rather than a paragraph.
      let first = direct,
        last = direct;
      while (first.previousSibling && !isBoundary(first.previousSibling))
        first = first.previousSibling;
      while (last.nextSibling && !isBoundary(last.nextSibling))
        last = last.nextSibling;
      const after = last.nextSibling;
      first.parentNode?.insertBefore(details, first);
      let next: Node | null = first;
      while (next && next !== after) {
        const following: Node | null = next.nextSibling;
        summary.append(next);
        next = following;
      }
      // Drop the line separator immediately following the heading.
      if (after instanceof HTMLBRElement) after.remove();
    } else if (direct !== host && direct.parentNode === host) {
      // Do not replace an existing block when the caret is on its boundary.
      (direct as ChildNode).after(details);
    } else host.append(details);
  }
  if (!summary.textContent?.trim()) {
    summary.replaceChildren(document.createTextNode("Main point"));
  }
  if (!body.childNodes.length) body.append(makeEmptyBullets());
  setCaret(summary, true);
  return true;
}

export function applyNestedListStyle(
  editor: HTMLElement,
  style: ListStyle,
): boolean {
  let range = rangeInEditor(editor);
  if (!range) return false;
  if (style === "toggle") return insertToggle(editor);
  if (style === "indent" || style === "outdent")
    return handleRichTab(editor, style === "outdent");
  if (summaryOf(range.startContainer)) return false; // Keep a toggle heading separate from its child list.
  let items = selectedListItems(editor, range);
  if (style === "none") {
    if (!items.length) return false;
    removeItems(items, editor);
    return true;
  }
  if (!items.length) {
    document.execCommand(
      ordered(style) ? "insertOrderedList" : "insertUnorderedList",
    );
    range = rangeInEditor(editor);
    if (!range) return false;
    items = selectedListItems(editor, range);
  }
  if (!items.length) return false;
  const restore = bookmark(editor, range);
  applyItems(items, style);
  restore(items[0]);
  return true;
}

export function handleRichTab(
  editor: HTMLElement,
  backwards: boolean,
): boolean {
  const range = rangeInEditor(editor);
  if (!range) return false;
  const summary = summaryOf(range.startContainer);
  if (summary && editor.contains(summary)) {
    if (!backwards) return enterToggle(summary);
    return true;
  }
  if (indentItems(editor, backwards)) return true;
  if (!backwards)
    return (
      document.execCommand("insertText", false, "\u00a0\u00a0\u00a0\u00a0") ||
      true
    );
  // Plain text outdent removes at most four preceding indentation characters.
  if (range.collapsed && range.startContainer.nodeType === Node.TEXT_NODE) {
    const text = range.startContainer.textContent || "";
    const prefix = text.slice(0, range.startOffset);
    const matched = prefix.match(/[ \t\u00a0]{1,4}$/);
    if (matched) {
      const r = document.createRange();
      r.setStart(range.startContainer, range.startOffset - matched[0].length);
      r.setEnd(range.startContainer, range.startOffset);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(r);
      document.execCommand("delete");
    }
  }
  return true;
}
export function handleToggleEnter(editor: HTMLElement): boolean {
  const range = rangeInEditor(editor);
  if (!range) return false;
  const summary = summaryOf(range.startContainer);
  return !!summary && editor.contains(summary) && enterToggle(summary);
}

/** Only the disclosure marker toggles in Edit mode; clicking heading text edits it. */
export function toggleSummaryAt(
  editor: HTMLElement,
  target: EventTarget | null,
  x: number,
): boolean {
  const summary =
    target instanceof Element ? target.closest<HTMLElement>("summary") : null;
  const details = summary?.parentElement;
  if (
    !summary ||
    !editor.contains(summary) ||
    !(details instanceof HTMLDetailsElement)
  )
    return false;
  if (x <= summary.getBoundingClientRect().left + 24) {
    if (details.open) setCaret(summary, true);
    details.open = !details.open;
  }
  return true;
}
