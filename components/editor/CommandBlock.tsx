"use client";
import { useMemo, useRef, useState } from "react";
import type { CodeBlock as CommandData } from "@/types/workspace";
import { tokenizeCommand } from "@/lib/workspace/command-highlight";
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
  const note = block.note || "";
  const [noteOpen, setNoteOpen] = useState(false);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const hasNote = !!note.trim();
  const showNote = hasNote || (edit && noteOpen);
  const tokens = useMemo(() => tokenizeCommand(raw), [raw]);
  const highlighted = tokens.map((token, i) =>
    token.tone === "plain" ? (
      token.text
    ) : (
      <span key={i} className={"cmd-token-" + token.tone}>
        {token.text}
      </span>
    ),
  );

  return (
    <div
      className={"block-item command-block" + (edit ? " editable-block" : "")}
    >
      <BlockActions id={block.id} index={index} total={total} />
      <div className="command-box command-enhanced">
        <div className="command-main-row">
          <span className="command-prompt" aria-hidden="true">
            $
          </span>
          {edit ? (
            <div className="command-field">
              <span
                className="command-mirror command-highlight-mirror"
                aria-hidden="true"
              >
                {highlighted}
                {"\u00a0"}
              </span>
              <textarea
                id={"command-editor-" + block.id}
                className="command-editor command-highlight-editor"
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
            <pre className="command-preview">{raw ? highlighted : " "}</pre>
          )}
          <div className="command-controls">
            {edit && !showNote && (
              <button
                type="button"
                className="vscode-copy-btn command-copy-btn command-add-note"
                title="Add command note"
                aria-label="Add command note"
                disabled={!s.canEdit}
                onClick={() => {
                  setNoteOpen(true);
                  requestAnimationFrame(() => noteInput.current?.focus());
                }}
              >
                <Icon name="plus" size={13} />
                <span>Note</span>
              </button>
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
        {showNote && (
          <div className="command-note-row">
            <Icon name="text" size={13} color="#94a3b8" />
            {edit ? (
              <div className="command-note-field">
                <span className="command-note-mirror" aria-hidden="true">
                  {note + "\u00a0"}
                </span>
                <textarea
                  ref={noteInput}
                  className="command-note-editor"
                  aria-label="Command note"
                  placeholder="What does this command do?"
                  rows={1}
                  readOnly={!s.canEdit}
                  value={note}
                  onFocus={() => {
                    setNoteOpen(true);
                    s.setActiveBlock(block.id);
                  }}
                  onBlur={() => setNoteOpen(false)}
                  onChange={(e) =>
                    s.updateBlock(block.id, { note: e.target.value })
                  }
                />
              </div>
            ) : (
              <div className="command-note-preview">{note}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
