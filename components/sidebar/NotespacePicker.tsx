"use client";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon, NotespaceIcon } from "@/components/ui/Icon";
export default function NotespacePicker() {
  const s = useWorkspace();
  const trigger = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    [mounted, setMounted] = useState(false),
    [position, setPosition] = useState<CSSProperties>({});
  useEffect(() => setMounted(true), []);
  const close = (focus = false) => {
    setOpen(false);
    if (focus) trigger.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = trigger.current?.getBoundingClientRect();
      if (!r?.width) {
        setOpen(false);
        return;
      }
      const below = innerHeight - r.bottom - 16,
        above = r.top - 16,
        up = below < 160 && above > below;
      setPosition({
        width: Math.min(r.width + 12, innerWidth - 16),
        left: Math.max(8, r.left - 6),
        maxHeight: Math.max(0, Math.min(336, up ? above : below)),
        top: up ? "auto" : r.bottom + 7,
        bottom: up ? innerHeight - r.top + 7 : "auto",
      });
    };
    place();
    window.addEventListener("resize", place);
    const outside = (e: PointerEvent) => {
      if (
        !list.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    const focus = requestAnimationFrame(() => {
      const el =
        list.current?.querySelector<HTMLButtonElement>(
          '[aria-checked="true"]',
        ) || list.current?.querySelector<HTMLButtonElement>("button");
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", outside);
      cancelAnimationFrame(focus);
    };
  }, [open]);
  useEffect(() => {
    if (!s.canEdit) setOpen(false);
  }, [s.canEdit]);
  const name = s.currentNs?.name || "Choose Notespace";
  return (
    <div className="notespace-panel">
      <div className="notespace-top">
        <span className="notespace-label">
          <Icon name="grid" size={12} stroke={2.4} color="#818cf8" />
          <span>Notespace</span>
        </span>
        <div className="notespace-btn-row">
          <button
            type="button"
            className="btn-new-notespace"
            title="Create a New Notespace"
            onClick={() => s.openNotespace("create")}
            disabled={!s.canEdit}
          >
            <Icon name="plus" size={11} stroke={2.6} />
            <span>New</span>
          </button>
          <button
            type="button"
            className="mini-sq-btn"
            title="Rename Active Notespace"
            onClick={() => s.openNotespace("rename")}
            disabled={!s.canEdit}
          >
            <Icon name="rename" size={11} />
          </button>
          <button
            type="button"
            id="btn-delete-notespace"
            className="mini-sq-btn danger"
            title="Delete Active Notespace"
            disabled={!s.currentNs || !s.canEdit}
            onClick={() => s.requestDeleteNotespace()}
          >
            <Icon name="trash" size={11} />
          </button>
        </div>
      </div>
      <button
        ref={trigger}
        id="notespace-switcher"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="ns-list"
        aria-label={"Notespace: " + name}
        disabled={!s.ready || s.syncing}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {s.currentNs ? (
          <>
            <NotespaceIcon name="book" />
            <span className="ns-name" title={name}>
              {name}
            </span>
            <NotespaceIcon name="down" />
          </>
        ) : (
          name
        )}
      </button>
      {mounted &&
        createPortal(
          <div
            ref={list}
            id="ns-list"
            hidden={!open}
            role="menu"
            aria-label="Notespaces"
            style={position}
            onKeyDown={(e) => {
              const items = Array.from(
                list.current?.querySelectorAll("button") || [],
              );
              const i = items.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              if (e.key === "Tab" || e.key === "Escape") {
                if (e.key === "Escape") e.preventDefault();
                close(true);
                return;
              }
              const dest = (
                {
                  ArrowDown: (i + 1) % items.length,
                  ArrowUp: (i + items.length - 1) % items.length,
                  Home: 0,
                  End: items.length - 1,
                } as Record<string, number>
              )[e.key];
              if (Number.isInteger(dest)) {
                e.preventDefault();
                items[dest]?.focus();
              }
            }}
          >
            {s.notespaces.map((ns) => (
              <button
                type="button"
                key={ns.id}
                tabIndex={-1}
                role="menuitemradio"
                aria-checked={ns.id === s.activeNotespaceId}
                onClick={() => {
                  close(true);
                  s.switchNotespace(ns.id);
                }}
              >
                <NotespaceIcon name="book" />
                <span className="ns-name" title={ns.name}>
                  {ns.name}
                </span>
                {ns.id === s.activeNotespaceId && (
                  <NotespaceIcon name="check" />
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
