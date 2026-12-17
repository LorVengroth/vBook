"use client";
import { useRef, useMemo } from "react";
import type { CodeBlock as CodeBlockData } from "@/types/workspace";
import { highlightVSCodeSyntax } from "@/lib/workspace/highlight";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import BlockActions from "./BlockActions";
const languages = [
  ["java", "Java / Spring"],
  ["typescript", "TypeScript / Next.js"],
  ["javascript", "JavaScript"],
  ["sql", "SQL / PostgreSQL"],
  ["bash", "Bash / Linux"],
  ["yaml", "YAML / Docker / K8s"],
  ["python", "Python"],
  ["json", "JSON"],
  ["xml", "HTML / XML"],
  ["css", "CSS"],
];
export default function CodeBlock({
  block,
  index,
  total,
}: {
  block: CodeBlockData;
  index: number;
  total: number;
}) {
  const s = useWorkspace(),
    edit = s.mode === "edit",
    pre = useRef<HTMLPreElement>(null),
    gutter = useRef<HTMLDivElement>(null);
  const raw = block.code || "",
    lang = block.language || "java",
    filename = block.filename || "Snippet.java";
  const highlighted = useMemo(
    () => highlightVSCodeSyntax(raw, lang),
    [raw, lang],
  );
  return (
    <div className={"block-item" + (edit ? " editable-block" : "")}>
      <BlockActions id={block.id} index={index} total={total} />
      <div className="vscode-box">
        <div className="vscode-top">
          <div className="vscode-left">
            <div className="dots">
              <span className="dot red" />
              <span className="dot yellow" />
              <span className="dot green" />
            </div>
            {edit ? (
              <input
                type="text"
                className="vscode-file-input"
                readOnly={!s.canEdit}
                value={block.filename}
                placeholder="Filename"
                onChange={(e) =>
                  s.updateBlock(block.id, { filename: e.target.value })
                }
              />
            ) : (
              <span className="vscode-file-text">{filename}</span>
            )}
          </div>
          <div className="vscode-right">
            {edit ? (
              <select
                className="vscode-lang-sel"
                disabled={!s.canEdit}
                value={lang}
                onChange={(e) =>
                  s.updateBlock(block.id, { language: e.target.value })
                }
              >
                {languages.map(([v, l]) => (
                  <option key={v} value={v} style={{ background: "#1e1e1e" }}>
                    {l}
                  </option>
                ))}
              </select>
            ) : (
              <span className="vscode-lang-tag">{lang}</span>
            )}
            <button
              type="button"
              className="vscode-copy-btn"
              onClick={() => void s.copyCode(raw, filename)}
            >
              <Icon name="copy" size={13} />
              <span>Copy</span>
            </button>
          </div>
        </div>
        <div className="vscode-body">
          <div ref={gutter} id={"lines-" + block.id} className="vscode-gutter">
            {raw.split("\n").map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <div className="vscode-stage">
            <pre
              aria-hidden="true"
              ref={pre}
              id={"highlight-" + block.id}
              className="vscode-pre"
            >
              <code dangerouslySetInnerHTML={{ __html: highlighted }} />
            </pre>
            {edit && (
              <textarea
                id={"code-textarea-" + block.id}
                className="vscode-ta"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                readOnly={!s.canEdit}
                value={raw}
                onFocus={() => s.setActiveBlock(block.id)}
                onChange={(e) =>
                  s.updateBlock(block.id, { code: e.target.value })
                }
                onScroll={(e) => {
                  if (pre.current) {
                    pre.current.scrollLeft = e.currentTarget.scrollLeft;
                    pre.current.scrollTop = e.currentTarget.scrollTop;
                  }
                  if (gutter.current)
                    gutter.current.scrollTop = e.currentTarget.scrollTop;
                }}
                onKeyDown={(e) => {
                  if (!s.canEdit || (e.key !== "Tab" && e.key !== "Enter"))
                    return;
                  e.preventDefault();
                  const ta = e.currentTarget,
                    begin = ta.selectionStart,
                    end = ta.selectionEnd,
                    before = ta.value.slice(0, begin);
                  let insert = "    ";
                  if (e.key === "Enter") {
                    const line = before.split("\n").pop() || "",
                      indent = line.match(/^\s*/)?.[0] || "";
                    insert =
                      "\n" + indent + (/[{:]$/.test(line.trim()) ? "    " : "");
                  }
                  const next = before + insert + ta.value.slice(end);
                  s.updateBlock(block.id, { code: next });
                  requestAnimationFrame(() =>
                    ta.setSelectionRange(
                      begin + insert.length,
                      begin + insert.length,
                    ),
                  );
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
