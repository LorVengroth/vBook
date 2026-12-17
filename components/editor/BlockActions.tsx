"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
export default function BlockActions({
  id,
  index,
  total,
  inline = false,
  image = false,
}: {
  id: string;
  index: number;
  total: number;
  inline?: boolean;
  image?: boolean;
}) {
  const s = useWorkspace();
  if (s.mode !== "edit") return null;
  const buttons = (
    <>
      <button
        type="button"
        className="block-act-btn"
        disabled={index === 0}
        onClick={() => s.moveBlock(id, -1)}
        title="Move Up"
      >
        <Icon name="up" size={12} stroke={2.4} />
      </button>
      <button
        type="button"
        className="block-act-btn"
        disabled={index === total - 1}
        onClick={() => s.moveBlock(id, 1)}
        title="Move Down"
      >
        <Icon name="moveDown" size={12} stroke={2.4} />
      </button>
      <button
        type="button"
        className="block-act-btn danger"
        onClick={() => s.removeBlock(id)}
        title={image ? "Delete Image" : "Delete Block"}
      >
        <Icon name="delete" size={12} stroke={2.4} />
      </button>
    </>
  );
  return inline ? buttons : <div className="block-actions">{buttons}</div>;
}
