"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceController } from "@/lib/workspace/controller";
import { BLOCK_DRAG_TYPE } from "@/components/editor/BlockActions";

type Target = { id: string; after: boolean };
export function useBlockDrag(
  store: WorkspaceController,
  pageId: string,
  enabled: boolean,
) {
  const stack = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<Target | null>(null);
  useEffect(() => {
    const root = stack.current;
    const scroll = root?.closest<HTMLElement>("#workspace-scroll");
    if (!enabled || !root || !scroll) return;
    let source: string | null = null,
      pointer: { x: number; y: number } | null = null,
      frame = 0,
      last = 0;
    const show = (value: Target | null) =>
      setTarget((old) =>
        old?.id === value?.id && old?.after === value?.after ? old : value,
      );
    const finish = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      pointer = null;
      source = null;
      show(null);
      store.endBlockDrag();
    };
    const targetAt = (y: number): Target | null => {
      const children = root.children;
      if (!children.length) return null;
      // Find the nearest block without measuring every block on long pages.
      let lo = 0,
        hi = children.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (y > children[mid].getBoundingClientRect().bottom) lo = mid + 1;
        else hi = mid;
      }
      const el = children[lo] as HTMLElement,
        id = el.dataset.blockId;
      const rect = el.getBoundingClientRect();
      return id ? { id, after: y >= rect.top + rect.height / 2 } : null;
    };
    const update = (time: number) => {
      frame = 0;
      if (
        !source ||
        !pointer ||
        !store.canEdit ||
        store.activePage?.id !== pageId
      ) {
        finish();
        return;
      }
      const rect = scroll.getBoundingClientRect();
      const edge = Math.min(145, rect.height / 3);
      const dt = last ? Math.min(40, time - last) : 16;
      last = time;
      let velocity = 0;
      if (pointer.y < rect.top + edge)
        velocity = -Math.min(1, (rect.top + edge - pointer.y) / edge);
      else if (pointer.y > rect.bottom - edge)
        velocity = Math.min(1, (pointer.y - rect.bottom + edge) / edge);
      // Accelerate as the pointer approaches an edge; keep scrolling while held.
      if (velocity)
        scroll.scrollTop +=
          Math.sign(velocity) * (0.12 + 1.05 * velocity * velocity) * dt;
      show(targetAt(pointer.y));
      frame = requestAnimationFrame(update);
    };
    const inside = (e: DragEvent) => {
      const r = scroll.getBoundingClientRect();
      return (
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom
      );
    };
    const start = (e: DragEvent) => {
      const handle = (e.target as Element | null)?.closest(
        ".block-drag-handle",
      );
      const id =
        handle?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
      if (!handle || !id || !store.canEdit || store.activePage?.id !== pageId)
        return;
      finish();
      source = id;
      store.beginBlockDrag();
      show(null);
    };
    const over = (e: DragEvent) => {
      if (
        !source ||
        !Array.from(e.dataTransfer?.types || []).includes(BLOCK_DRAG_TYPE)
      )
        return;
      if (!store.canEdit || store.activePage?.id !== pageId) {
        finish();
        return;
      }
      if (!inside(e)) {
        pointer = null;
        last = 0;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        show(null);
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      pointer = { x: e.clientX, y: e.clientY };
      show(targetAt(e.clientY));
      if (!frame) frame = requestAnimationFrame(update);
    };
    const drop = (e: DragEvent) => {
      if (
        !source ||
        !Array.from(e.dataTransfer?.types || []).includes(BLOCK_DRAG_TYPE)
      )
        return;
      const id = source,
        value = inside(e) ? targetAt(e.clientY) : null;
      e.preventDefault();
      e.stopPropagation();
      finish();
      if (value && store.canEdit && store.activePage?.id === pageId)
        store.reorderBlock(id, value.id, value.after);
    };
    const leave = (e: DragEvent) => {
      if (!source) return;
      if (
        e.relatedTarget === null &&
        (e.clientX <= 0 ||
          e.clientY <= 0 ||
          e.clientX >= innerWidth ||
          e.clientY >= innerHeight)
      ) {
        pointer = null;
        last = 0;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        show(null);
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && source) finish();
    };
    root.addEventListener("dragstart", start);
    document.addEventListener("dragover", over, true);
    document.addEventListener("drop", drop, true);
    document.addEventListener("dragend", finish, true);
    document.addEventListener("dragleave", leave, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("blur", finish);
    return () => {
      root.removeEventListener("dragstart", start);
      document.removeEventListener("dragover", over, true);
      document.removeEventListener("drop", drop, true);
      document.removeEventListener("dragend", finish, true);
      document.removeEventListener("dragleave", leave, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", finish);
      finish();
    };
  }, [store, pageId, enabled]);
  return { stack, target };
}
