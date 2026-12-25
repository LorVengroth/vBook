"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { dateKey, dateLabel } from "@/lib/workspace/self-manage";
import {
  calendarDate,
  calendarDays,
  moveCalendarDay,
  moveCalendarMonth,
} from "@/lib/workspace/task-calendar";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const fullLabel = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString(undefined, {
    dateStyle: "full",
    timeZone: "UTC",
  });

export default function TaskDatePicker({
  value,
  onChange,
  disabled = false,
  label = "Deadline",
}: {
  value: string;
  onChange: (date: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const today = dateKey();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => calendarDate(value) ?? today);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);
  const id = useId();
  const heading = new Date(
    active.slice(0, 7) + "-01T00:00:00Z",
  ).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  function close(restore = false) {
    focusDay.current = false;
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (!open || !focusDay.current) return;
    focusDay.current = false;
    grid.current
      ?.querySelector<HTMLButtonElement>('[tabindex="0"]')
      ?.focus({ preventScroll: true });
  }, [open, active]);

  function pick(day: string) {
    onChange(day);
    close(true);
  }
  function moveByKey(e: KeyboardEvent<HTMLButtonElement>, day: string) {
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    let next: string | null;
    switch (e.key) {
      case "ArrowLeft":
        next = moveCalendarDay(day, -1);
        break;
      case "ArrowRight":
        next = moveCalendarDay(day, 1);
        break;
      case "ArrowUp":
        next = moveCalendarDay(day, -7);
        break;
      case "ArrowDown":
        next = moveCalendarDay(day, 7);
        break;
      case "Home":
        next = moveCalendarDay(day, -weekday);
        break;
      case "End":
        next = moveCalendarDay(day, 6 - weekday);
        break;
      case "PageUp":
        next = moveCalendarMonth(day, e.shiftKey ? -12 : -1);
        break;
      case "PageDown":
        next = moveCalendarMonth(day, e.shiftKey ? 12 : 1);
        break;
      default:
        return;
    }
    e.preventDefault();
    if (next && next !== active) {
      focusDay.current = true;
      setActive(next);
    }
  }
  return (
    <div
      className="sm-editor-field sm-date-field"
      ref={root}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close(true);
        }
      }}
    >
      <span id={id + "-label"}>{label}</span>
      <button
        type="button"
        ref={trigger}
        className="sm-date-trigger"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? id + "-calendar" : undefined}
        aria-label={label + ": " + (value ? dateLabel(value) : "Choose a date")}
        onClick={() => {
          if (open) {
            close();
            return;
          }
          setActive(calendarDate(value) ?? today);
          focusDay.current = true;
          setOpen(true);
        }}
      >
        <span>{value ? dateLabel(value) : "Choose a date"}</span>
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      </button>
      {!value && <span className="sm-muted">Choose a date before saving.</span>}
      {open && (
        <div
          className="sm-calendar"
          id={id + "-calendar"}
          role="group"
          aria-labelledby={id + "-label"}
        >
          <div className="sm-calendar-head">
            <button
              type="button"
              className="sm-icon-btn"
              aria-label="Previous month"
              disabled={!moveCalendarMonth(active, -1)}
              onClick={() => {
                const next = moveCalendarMonth(active, -1);
                if (next) setActive(next);
              }}
            >
              <Icon name="right" className="sm-prev-month" size={17} />
            </button>
            <strong aria-live="polite">{heading}</strong>
            <button
              type="button"
              className="sm-icon-btn"
              aria-label="Next month"
              disabled={!moveCalendarMonth(active, 1)}
              onClick={() => {
                const next = moveCalendarMonth(active, 1);
                if (next) setActive(next);
              }}
            >
              <Icon name="right" size={17} />
            </button>
          </div>
          <div
            className="sm-calendar-grid sm-calendar-weekdays"
            aria-hidden="true"
          >
            {weekdays.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
          <div className="sm-calendar-grid" ref={grid} aria-label={heading}>
            {calendarDays(active).map((day, i) =>
              day ? (
                <button
                  key={day}
                  type="button"
                  className={
                    "sm-calendar-day" +
                    (day.slice(0, 7) !== active.slice(0, 7) ? " outside" : "")
                  }
                  aria-label={fullLabel(day)}
                  aria-pressed={day === value}
                  aria-current={day === today ? "date" : undefined}
                  tabIndex={day === active ? 0 : -1}
                  onKeyDown={(e) => moveByKey(e, day)}
                  onClick={() => pick(day)}
                >
                  {Number(day.slice(8))}
                </button>
              ) : (
                <span key={"empty-" + i} />
              ),
            )}
          </div>
          <div className="sm-calendar-footer">
            <button
              type="button"
              className="sm-calendar-clear"
              onClick={() => pick("")}
            >
              Clear
            </button>
            <button
              type="button"
              className="sm-calendar-today"
              onClick={() => pick(today)}
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
