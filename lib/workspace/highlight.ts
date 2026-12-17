import { escapeHtml } from "./tree";
const VS_KEYWORDS = new Set([
  "public",
  "private",
  "protected",
  "class",
  "interface",
  "enum",
  "struct",
  "extends",
  "implements",
  "new",
  "void",
  "static",
  "final",
  "abstract",
  "synchronized",
  "volatile",
  "transient",
  "native",
  "const",
  "let",
  "var",
  "function",
  "def",
  "fn",
  "val",
  "type",
  "namespace",
  "module",
  "declare",
  "boolean",
  "byte",
  "short",
  "int",
  "long",
  "float",
  "double",
  "char",
  "true",
  "false",
  "null",
  "undefined",
  "None",
  "True",
  "False",
  "this",
  "super",
  "self",
  "typeof",
  "instanceof",
  "in",
  "of",
  "as",
  "is",
  "readonly",
  "async",
  "package",
  "lambda",
  "global",
  "nonlocal",
  "del",
  "pass",
  "select",
  "from",
  "where",
  "join",
  "inner",
  "left",
  "right",
  "outer",
  "full",
  "on",
  "group",
  "by",
  "order",
  "having",
  "limit",
  "offset",
  "insert",
  "into",
  "values",
  "update",
  "set",
  "delete",
  "create",
  "table",
  "alter",
  "drop",
  "index",
  "view",
  "trigger",
  "database",
  "schema",
  "with",
  "recursive",
  "union",
  "all",
  "distinct",
  "and",
  "or",
  "not",
  "exists",
  "between",
  "like",
  "ilike",
  "nulls",
  "first",
  "last",
  "asc",
  "desc",
  "primary",
  "key",
  "foreign",
  "references",
  "constraint",
  "serial",
  "bigserial",
  "varchar",
  "text",
  "integer",
  "bigint",
  "numeric",
  "timestamp",
  "jsonb",
  "run",
  "cmd",
  "entrypoint",
  "expose",
  "env",
  "workdir",
  "copy",
  "add",
  "arg",
  "volume",
  "user",
  "healthcheck",
  "echo",
  "export",
  "sudo",
  "docker",
  "kubectl",
  "git",
  "npm",
  "npx",
  "mvn",
  "gradle",
]);

const VS_CONTROL_FLOW = new Set([
  "return",
  "if",
  "else",
  "elif",
  "for",
  "while",
  "do",
  "switch",
  "case",
  "default",
  "break",
  "continue",
  "import",
  "export",
  "from",
  "try",
  "catch",
  "except",
  "finally",
  "throw",
  "throws",
  "raise",
  "await",
  "yield",
  "match",
]);

const VS_BUILTIN_TYPES = new Set([
  "String",
  "Integer",
  "Long",
  "Double",
  "Float",
  "Boolean",
  "Character",
  "Byte",
  "Short",
  "Object",
  "Class",
  "System",
  "Math",
  "Thread",
  "Runnable",
  "Exception",
  "RuntimeException",
  "Optional",
  "List",
  "ArrayList",
  "LinkedList",
  "Map",
  "HashMap",
  "Set",
  "HashSet",
  "Queue",
  "Deque",
  "Stack",
  "Collection",
  "Collections",
  "Arrays",
  "Stream",
  "Collectors",
  "CompletableFuture",
  "ResponseEntity",
  "Promise",
  "Array",
  "Record",
  "Partial",
  "Required",
  "Pick",
  "Omit",
  "Date",
  "RegExp",
  "Error",
  "JSON",
  "console",
  "window",
  "document",
  "React",
  "JSX",
  "HTMLElement",
  "Node",
  "Buffer",
]);

export function highlightVSCodeSyntax(code: string, lang = "java") {
  if (!code) return "\n";

  const tokenRegex = new RegExp(
    [
      "(\\/\\*[\\s\\S]*?\\*\\/|<!--[\\s\\S]*?-->)",
      "(\\/\\/[^\\n]*|--[^\\n]*|(?:^|\\s)#(?![0-9a-fA-F]{3,8}\\b)[^\\n]*)",
      "(`(?:\\\\[\\s\\S]|[^\\\\`])*`|\"(?:\\\\.|[^\"\\\\\\n])*\"|'(?:\\\\.|[^'\\\\\\n])*')",
      "(@[A-Za-z_$][\\w$]*)",
      "(<\\/?[A-Za-z][\\w.-]*)",
      "\\b(0x[0-9a-fA-F]+|\\d+(?:\\.\\d+)?[fFdDlL]?)\\b",
      "\\b([A-Za-z_$][\\w$]*)\\b",
    ].join("|"),
    "gm",
  );

  let result = "";
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(code.slice(lastIndex, match.index));
    }

    const [
      full,
      multiComment,
      singleComment,
      strLit,
      annotation,
      htmlTag,
      numLit,
      ident,
    ] = match;

    if (multiComment !== undefined) {
      result += `<span class="tok-comment">${escapeHtml(multiComment)}</span>`;
    } else if (singleComment !== undefined) {
      const sp = singleComment.match(/^(\s*)(#.*)$/);
      if (sp) {
        result += `${escapeHtml(sp[1])}<span class="tok-comment">${escapeHtml(sp[2])}</span>`;
      } else {
        result += `<span class="tok-comment">${escapeHtml(singleComment)}</span>`;
      }
    } else if (strLit !== undefined) {
      const afterStr = code.slice(tokenRegex.lastIndex);
      if (
        /^\s*:/.test(afterStr) &&
        (lang === "json" ||
          lang === "yaml" ||
          lang === "typescript" ||
          lang === "javascript")
      ) {
        result += `<span class="tok-prop">${escapeHtml(strLit)}</span>`;
      } else {
        result += `<span class="tok-string">${escapeHtml(strLit)}</span>`;
      }
    } else if (annotation !== undefined) {
      result += `<span class="tok-anno">${escapeHtml(annotation)}</span>`;
    } else if (htmlTag !== undefined) {
      const isComp = /^<\/?[A-Z]/.test(htmlTag);
      const slash = htmlTag.startsWith("</") ? "&lt;/" : "&lt;";
      const tagName = htmlTag.replace(/^<\/?/, "");
      result += `<span class="tok-operator">${slash}</span><span class="${isComp ? "tok-type" : "tok-tag"}">${escapeHtml(tagName)}</span>`;
    } else if (numLit !== undefined) {
      result += `<span class="tok-number">${escapeHtml(numLit)}</span>`;
    } else if (ident !== undefined) {
      const lower = ident.toLowerCase();
      const afterIdent = code.slice(tokenRegex.lastIndex);
      const beforeIdent = code.slice(Math.max(0, match.index - 2), match.index);

      if (
        VS_CONTROL_FLOW.has(ident) ||
        (lang === "sql" && VS_CONTROL_FLOW.has(lower))
      ) {
        result += `<span class="tok-control">${escapeHtml(ident)}</span>`;
      } else if (
        VS_KEYWORDS.has(ident) ||
        (lang === "sql" && VS_KEYWORDS.has(lower))
      ) {
        result += `<span class="tok-keyword">${escapeHtml(ident)}</span>`;
      } else if (/^\s*\(/.test(afterIdent)) {
        result += `<span class="tok-function">${escapeHtml(ident)}</span>`;
      } else if (
        /^\s*:/.test(afterIdent) &&
        (lang === "yaml" ||
          lang === "typescript" ||
          lang === "javascript" ||
          lang === "css")
      ) {
        result += `<span class="tok-prop">${escapeHtml(ident)}</span>`;
      } else if (
        VS_BUILTIN_TYPES.has(ident) ||
        /^[A-Z][A-Za-z0-9_$]*$/.test(ident)
      ) {
        result += `<span class="tok-type">${escapeHtml(ident)}</span>`;
      } else if (/\.\s*$/.test(beforeIdent)) {
        result += `<span class="tok-prop">${escapeHtml(ident)}</span>`;
      } else {
        result += `<span class="tok-prop">${escapeHtml(ident)}</span>`;
      }
    } else {
      result += escapeHtml(full);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < code.length) {
    result += escapeHtml(code.slice(lastIndex));
  }

  if (code.endsWith("\n")) {
    result += " ";
  }

  return result;
}
