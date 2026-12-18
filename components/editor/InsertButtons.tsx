"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
export default function InsertButtons({
  bottom = false,
}: {
  bottom?: boolean;
}) {
  const s = useWorkspace();
  return (
    <div className={bottom ? "bottom-insert-bar" : "insert-group"}>
      <button
        type="button"
        className="ins-btn note"
        title={bottom ? "Add text at end" : "Add text after selected block"}
        disabled={!s.canEdit}
        onClick={() => s.addBlock("text", !bottom)}
      >
        {!bottom && <Icon name="text" size={13} stroke={2.4} color="#38bdf8" />}
        <span>+ Text Note</span>
      </button>
      <button
        type="button"
        className="ins-btn command"
        title={
          bottom ? "Add command at end" : "Add command after selected block"
        }
        disabled={!s.canEdit}
        onClick={() => s.addBlock("command", !bottom)}
      >
        {!bottom && (
          <span className="command-button-symbol" aria-hidden="true">
            $
          </span>
        )}
        <span>+ Command</span>
      </button>
      <button
        type="button"
        className="ins-btn code"
        title={bottom ? "Add code at end" : "Add code after selected block"}
        disabled={!s.canEdit}
        onClick={() => s.addBlock("code", !bottom)}
      >
        {!bottom && <Icon name="code" size={13} stroke={2.4} color="#818cf8" />}
        <span>+ VS Code Block</span>
      </button>
      <button
        type="button"
        className="ins-btn img"
        title={bottom ? "Add image at end" : "Add image after selected block"}
        disabled={!s.canEdit}
        onClick={() => s.addBlock("image", !bottom)}
      >
        {!bottom && (
          <Icon name="image" size={13} stroke={2.4} color="#34d399" />
        )}
        <span>+ Image</span>
      </button>
      <button
        type="button"
        className="ins-btn table"
        title={bottom ? "Add table at end" : "Add table after selected block"}
        disabled={!s.canEdit}
        onClick={() => s.addBlock("table", !bottom)}
      >
        <Icon name="grid" size={13} color="#a5b4fc" />
        <span>+ Table</span>
      </button>
    </div>
  );
}
