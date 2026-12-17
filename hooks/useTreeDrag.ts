"use client";
import { useEffect, useRef, useState } from "react";
import type { WorkspaceController } from "@/lib/workspace/controller";

const TREE_DRAG = "application/x-vbook-tree-node";
type Destination = { parentId: string | null; error: string };
export function useTreeDrag(
  store: WorkspaceController,
  enabled: boolean,
  notespaceId: string,
) {
  const root = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string | null>(null);
  const [target, setTarget] = useState<Destination | null>(null);
  const [hoverExpanded, setHoverExpanded] = useState<Set<string>>(new Set());
  useEffect(() => {
    const tree = root.current;
    if (!enabled || !tree) return;
    let dragging: string | null = null;
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    let lastTime = 0;
    let hovered: string | null = null;
    let hoverSince = 0;
    let expanded = new Set<string>();
    const allowed = () =>
      store.canEdit && !store.dialog && store.activeNotespaceId === notespaceId;
    const show = (value: Destination | null) =>
      setTarget((old) =>
        old?.parentId === value?.parentId && old?.error === value?.error
          ? old
          : value,
      );
    const stopMotion = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      pointer = null;
      hovered = null;
      hoverSince = 0;
      show(null);
    };
    const finish = () => {
      const wasDragging = dragging !== null;
      dragging = null;
      stopMotion();
      expanded = new Set();
      setSource(null);
      setHoverExpanded(expanded);
      if (wasDragging) store.endTreeDrag();
    };
    const destinationAt = (x: number, y: number): Destination | null => {
      if (!dragging || !allowed()) return null;
      const hit = document.elementFromPoint(x, y);
      if (!hit || !tree.contains(hit)) return null;
      const row = hit.closest<HTMLElement>("[data-tree-node-id]");
      // The dedicated root zone and empty tree space both mean top level.
      if (!row || hit.closest("[data-tree-root-drop]"))
        return { parentId: null, error: store.nodeMoveError(dragging, null) };
      if (row.dataset.treeKind !== "folder") return null;
      const parentId = row.dataset.treeNodeId!;
      return { parentId, error: store.nodeMoveError(dragging, parentId) };
    };
    const updateTarget = (value: Destination | null, time: number) => {
      show(value);
      const id = value?.parentId ?? null;
      // Hover expansion is temporary, so a cancelled drag does not modify JSON.
      if (!id || value?.error) {
        hovered = null;
        hoverSince = 0;
        return;
      }
      if (id !== hovered) {
        hovered = id;
        hoverSince = time;
      } else if (!expanded.has(id) && time - hoverSince > 650) {
        expanded = new Set(expanded).add(id);
        setHoverExpanded(expanded);
      }
    };
    const tick = (time: number) => {
      frame = 0;
      if (!dragging || !pointer || !allowed()) {
        finish();
        return;
      }
      const rect = tree.getBoundingClientRect();
      const edge = Math.min(65, rect.height / 4);
      const dt = lastTime ? Math.min(40, time - lastTime) : 16;
      lastTime = time;
      const distance = pointer.y - rect.top;
      let velocity =
        distance < edge
          ? -(1 - distance / edge)
          : rect.bottom - pointer.y < edge
            ? 1 - (rect.bottom - pointer.y) / edge
            : 0;
      velocity = Math.max(-1, Math.min(1, velocity));
      // The visible root strip is a target, not a scroll trigger.
      const hit = document.elementFromPoint(pointer.x, pointer.y);
      if (hit?.closest("[data-tree-root-drop]")) velocity = 0;
      if (velocity) tree.scrollTop += velocity * dt * 0.85;
      updateTarget(destinationAt(pointer.x, pointer.y), time);
      frame = requestAnimationFrame(tick);
    };
    const start = (event: DragEvent) => {
      const handle = (event.target as Element | null)?.closest<HTMLElement>(
        "[data-tree-drag-id]",
      );
      const id = handle?.dataset.treeDragId;
      if (!id || !allowed() || !event.dataTransfer) return;
      finish();
      dragging = id;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(TREE_DRAG, id);
      store.beginTreeDrag();
      setSource(id);
    };
    const ours = (event: DragEvent) =>
      !!dragging &&
      Array.from(event.dataTransfer?.types || []).includes(TREE_DRAG);
    const over = (event: DragEvent) => {
      if (!ours(event)) return;
      if (!allowed()) {
        finish();
        return;
      }
      // Do not allow a tree drag to behave like a text or image drop in the editor.
      event.preventDefault();
      event.stopPropagation();
      const rect = tree.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      ) {
        if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
        stopMotion();
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      const value = destinationAt(pointer.x, pointer.y);
      if (event.dataTransfer)
        event.dataTransfer.dropEffect = value && !value.error ? "move" : "none";
      updateTarget(value, performance.now());
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const drop = (event: DragEvent) => {
      if (!ours(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const id = dragging!;
      const value = destinationAt(event.clientX, event.clientY);
      // Revalidate at drop time. Never act on a stale hover target.
      if (event.dataTransfer?.getData(TREE_DRAG) === id && value && allowed())
        store.moveNode(id, value.parentId);
      finish();
    };
    const leave = (event: DragEvent) => {
      if (
        dragging &&
        event.relatedTarget === null &&
        (event.clientX <= 0 ||
          event.clientY <= 0 ||
          event.clientX >= innerWidth ||
          event.clientY >= innerHeight)
      )
        stopMotion();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dragging) finish();
    };
    tree.addEventListener("dragstart", start);
    document.addEventListener("dragover", over, true);
    document.addEventListener("drop", drop, true);
    document.addEventListener("dragend", finish, true);
    document.addEventListener("dragleave", leave, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("blur", finish);
    return () => {
      tree.removeEventListener("dragstart", start);
      document.removeEventListener("dragover", over, true);
      document.removeEventListener("drop", drop, true);
      document.removeEventListener("dragend", finish, true);
      document.removeEventListener("dragleave", leave, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", finish);
      finish();
    };
  }, [store, enabled, notespaceId]);
  return { root, source, target, hoverExpanded };
}
