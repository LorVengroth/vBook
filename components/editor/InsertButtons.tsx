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
        onClick={() => s.addBlock("text")}
      >
        {!bottom && <Icon name="text" size={13} stroke={2.4} color="#38bdf8" />}
        <span>+ Text Note</span>
      </button>
      <button
        type="button"
        className="ins-btn code"
        onClick={() => s.addBlock("code")}
      >
        {!bottom && <Icon name="code" size={13} stroke={2.4} color="#818cf8" />}
        <span>+ VS Code Block</span>
      </button>
      <button
        type="button"
        className="ins-btn img"
        onClick={() => s.addBlock("image")}
      >
        {!bottom && (
          <Icon name="image" size={13} stroke={2.4} color="#34d399" />
        )}
        <span>+ Image</span>
      </button>
    </div>
  );
}
