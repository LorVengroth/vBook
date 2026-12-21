"use client";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { NotespaceIcon } from "./Icon";

export default function StyledDropdown({
  value,
  options,
  onChange,
  label,
  id,
  className = "",
  menuClassName = "",
  menuMinWidth = 210,
  menuMaxHeight = 376,
  disabled = false,
  restoreFocusOnSelect = true,
  leadingIcon,
}: {
  value: string;
  options: readonly (readonly [string, string, string?])[];
  onChange: (value: string) => void;
  label: string;
  id?: string;
  className?: string;
  menuClassName?: string;
  menuMinWidth?: number;
  menuMaxHeight?: number;
  disabled?: boolean;
  restoreFocusOnSelect?: boolean;
  /** Optional decorative icon for a visibly labeled trigger. */
  leadingIcon?: ReactNode;
}) {
  const uid = useId(),
    menuId = uid + "-menu";
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState<CSSProperties>({});
  const selected = options.find(([key]) => key === value);
  const close = (restore = false) => {
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = trigger.current?.getBoundingClientRect();
      if (!r?.width || r.bottom < 0 || r.top > innerHeight) {
        setOpen(false);
        return;
      }
      const width = Math.min(
        Math.max(r.width + 12, menuMinWidth),
        innerWidth - 16,
      );
      const below = innerHeight - r.bottom - 15,
        above = r.top - 15;
      const preferred = menuClassName
        ? Math.min(menuMaxHeight, menu.current?.scrollHeight || menuMaxHeight)
        : 240;
      const up = below < preferred && above > below;
      setPosition({
        width,
        left: Math.max(8, Math.min(r.left - 6, innerWidth - width - 8)),
        maxHeight: Math.max(0, Math.min(menuMaxHeight, up ? above : below)),
        top: up ? "auto" : r.bottom + 7,
        bottom: up ? innerHeight - r.top + 7 : "auto",
      });
    };
    place();
    const outside = (e: PointerEvent) => {
      if (
        !menu.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside);
    const focus = requestAnimationFrame(() => {
      const item =
        menu.current?.querySelector<HTMLButtonElement>(
          '[aria-checked="true"]',
        ) || menu.current?.querySelector("button");
      item?.focus({ preventScroll: true });
      item?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside);
      cancelAnimationFrame(focus);
    };
  }, [open, menuClassName, menuMinWidth, menuMaxHeight]);
  return (
    <>
      <button
        type="button"
        id={id}
        ref={trigger}
        className={className + " styled-dropdown-trigger"}
        disabled={disabled}
        aria-label={label + ": " + (selected?.[1] || value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {leadingIcon && (
          <span className="styled-dropdown-leading-icon" aria-hidden="true">
            {leadingIcon}
          </span>
        )}
        <span className="styled-dropdown-value">{selected?.[1] || value}</span>
        <NotespaceIcon name="down" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            className={
              "styled-dropdown-menu" +
              (menuClassName ? " " + menuClassName : "")
            }
            id={menuId}
            role="menu"
            aria-label={label}
            style={position}
            onKeyDown={(e) => {
              const items = Array.from(
                menu.current?.querySelectorAll("button") || [],
              );
              const index = items.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              if (e.key === "Escape" || e.key === "Tab") {
                if (e.key === "Escape") e.preventDefault();
                close(true);
                return;
              }
              const dest = (
                {
                  ArrowDown: (index + 1) % items.length,
                  ArrowUp: (index + items.length - 1) % items.length,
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
            {options.map(([key, text, subtitle]) => (
              <button
                key={key}
                type="button"
                tabIndex={-1}
                role="menuitemradio"
                aria-checked={key === value}
                onClick={() => {
                  onChange(key);
                  close(restoreFocusOnSelect);
                }}
              >
                {subtitle ? (
                  <span className="styled-dropdown-option-copy">
                    <strong>{text}</strong>
                    <small>{subtitle}</small>
                  </span>
                ) : (
                  <span>{text}</span>
                )}
                {key === value && <NotespaceIcon name="check" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
