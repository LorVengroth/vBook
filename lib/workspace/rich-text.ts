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
