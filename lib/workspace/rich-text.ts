export function safeRichHTML(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = String(html || "");
  const allowed = new Set([
    "B",
    "STRONG",
    "I",
    "EM",
    "U",
    "S",
    "STRIKE",
    "DEL",
    "SUB",
    "SUP",
    "SPAN",
    "FONT",
    "BR",
    "P",
    "DIV",
    "UL",
    "OL",
    "LI",
    "DETAILS",
    "SUMMARY",
    "PRE",
    "CODE",
    "BLOCKQUOTE",
    "A",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HR",
    "TABLE",
    "THEAD",
    "TBODY",
    "TR",
    "TD",
    "TH",
  ]);
  const styleProps = [
    "color",
    "background-color",
    "font-size",
    "font-weight",
    "font-style",
    "font-family",
    "text-decoration",
    "text-align",
    "white-space",
    "list-style-type",
  ];
  for (const el of Array.from(template.content.querySelectorAll("*"))) {
    if (!allowed.has(el.tagName)) {
      if (
        [
          "SCRIPT",
          "STYLE",
          "IFRAME",
          "OBJECT",
          "EMBED",
          "SVG",
          "MATH",
          "TEMPLATE",
          "LINK",
          "META",
          "BASE",
          "FORM",
          "INPUT",
          "BUTTON",
        ].includes(el.tagName)
      )
        el.remove();
      else el.replaceWith(...el.childNodes);
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name === "style") {
        const keep = [];
        for (const prop of styleProps) {
          const v = (el as HTMLElement).style.getPropertyValue(prop);
          if (v && !/url\s*\(|expression\s*\(|var\s*\(/i.test(v))
            keep.push(prop + ":" + v);
        }
        if (keep.length) el.setAttribute("style", keep.join(";"));
        else el.removeAttribute("style");
      } else if (name === "href" && el.tagName === "A") {
        if (!/^(https?:\/\/|mailto:|#)/i.test(attr.value.trim()))
          el.removeAttribute(attr.name);
      } else if (name === "open" && el.tagName === "DETAILS") {
        el.setAttribute("open", "");
      } else if (
        (name === "data-vbook-main" || name === "data-vbook-toggle-item") &&
        el.tagName === "LI"
      ) {
        if (attr.value !== "true") el.removeAttribute(name);
      } else if (
        name === "data-vbook-toggle-body" &&
        el.tagName === "DIV" &&
        el.parentElement?.tagName === "DETAILS"
      ) {
        if (attr.value !== "true") el.removeAttribute(name);
      } else if (
        (name === "start" && el.tagName === "OL") ||
        (name === "value" && el.tagName === "LI")
      ) {
        if (!/^-?\d+$/.test(attr.value)) el.removeAttribute(attr.name);
      } else if (
        ![
          "color",
          "size",
          "face",
          "align",
          "colspan",
          "rowspan",
          "title",
        ].includes(name)
      )
        el.removeAttribute(attr.name);
    }
    if (el.tagName === "A") {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  }
  return template.innerHTML;
}

export type ListStyle =
  | "disc"
  | "circle"
  | "square"
  | "decimal"
  | "lower-alpha"
  | "upper-alpha"
  | "lower-roman"
  | "upper-roman"
  | "main"
  | "toggle"
  | "indent"
  | "outdent"
  | "none";

export function rangeInEditor(editor: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const r = selection.getRangeAt(0);
  return editor.contains(r.startContainer) && editor.contains(r.endContainer)
    ? r
    : null;
}

export function selectionLists(
  editor: HTMLElement,
  range: Range,
): HTMLElement[] {
  return Array.from(editor.querySelectorAll<HTMLElement>("ul,ol")).filter(
    (list) => {
      return (
        list.contains(range.startContainer) ||
        list.contains(range.endContainer) ||
        (!range.collapsed && range.intersectsNode(list))
      );
    },
  );
}
