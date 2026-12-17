"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
export const BLOCK_DRAG_TYPE = "application/x-vbook-block";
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
        className="block-act-btn block-drag-handle"
        draggable={s.canEdit}
        disabled={!s.canEdit || total < 2}
        title="Drag to reorder"
        aria-label="Drag to reorder"
        onClick={() => s.setActiveBlock(id)}
        onDragStart={(e) => {
          if (!s.canEdit || total < 2) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData(BLOCK_DRAG_TYPE, id);
        }}
      >
        <span className="block-grip" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="block-act-btn"
        disabled={!s.canEdit || index === 0}
        onClick={() => s.moveBlock(id, -1)}
        title="Move Up"
      >
        <Icon name="up" size={12} stroke={2.4} />
      </button>
      <button
        type="button"
        className="block-act-btn"
        disabled={!s.canEdit || index === total - 1}
        onClick={() => s.moveBlock(id, 1)}
        title="Move Down"
      >
        <Icon name="moveDown" size={12} stroke={2.4} />
      </button>
      <button
        type="button"
        className="block-act-btn danger"
        disabled={!s.canEdit}
        onClick={() => s.removeBlock(id)}
        title={image ? "Delete Image" : "Delete Block"}
      >
        <Icon name="delete" size={12} stroke={2.4} />
      </button>
    </>
  );
  return inline ? buttons : <div className="block-actions">{buttons}</div>;
}
