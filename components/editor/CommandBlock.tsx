"use client";
import type { CodeBlock as CommandData } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import BlockActions from "./BlockActions";

export default function CommandBlock({
  block,
  index,
  total,
}: {
  block: CommandData;
  index: number;
  total: number;
}) {
  const s = useWorkspace();
  const edit = s.mode === "edit";
  const raw = block.code || "";
  return (
    <div
      className={"block-item command-block" + (edit ? " editable-block" : "")}
    >
      <BlockActions id={block.id} index={index} total={total} />
      <div className="command-box">
        <span className="command-prompt" aria-hidden="true">
          $
        </span>
        {edit ? (
          <div className="command-field">
            <span className="command-mirror" aria-hidden="true">
              {raw + "\u00a0"}
            </span>
            <textarea
              id={"command-editor-" + block.id}
              className="command-editor"
              aria-label="Shell command"
              placeholder="Write or paste a command..."
              rows={1}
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
            />
          </div>
        ) : (
          <pre className="command-preview">{raw || " "}</pre>
        )}
        <button
          type="button"
          className="vscode-copy-btn command-copy-btn"
          aria-label="Copy command"
          title="Copy command"
          disabled={!raw}
          onClick={() => void s.copyCode(raw, "command")}
        >
          <Icon name="copy" size={13} />
          <span>Copy</span>
        </button>
      </div>
    </div>
  );
}
