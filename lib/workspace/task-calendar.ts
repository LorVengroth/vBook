// Calendar math uses UTC dates, avoiding DST shifts while keeping the saved
// deadline as a plain YYYY-MM-DD string (not an instant or timezone).
const MIN = "0001-01-01";
const MAX = "9999-12-31";

export function calendarDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < MIN || value > MAX)
    return null;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
    ? value
    : null;
}

export function moveCalendarDay(day: string, offset: number): string | null {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999) return null;
  return d.toISOString().slice(0, 10);
}

export function moveCalendarMonth(day: string, offset: number): string | null {
  const d = new Date(day + "T00:00:00Z");
  const wanted = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999) return null;
  const end = new Date(d);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(wanted, end.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

export function calendarDays(month: string): (string | null)[] {
  const first = month.slice(0, 7) + "-01";
  const weekday = new Date(first + "T00:00:00Z").getUTCDay();
  return Array.from({ length: 42 }, (_, i) =>
    moveCalendarDay(first, i - weekday),
  );
}

// Count calendar days, not 24-hour periods in the device's local timezone.
// "today" is supplied from the user's local date; stored deadlines stay unchanged.
export function deadlineCountdown(
  deadline: string,
  today: string,
): { days: number; label: string; tone: "safe" | "soon" | "urgent" } | null {
  if (!calendarDate(deadline) || !calendarDate(today)) return null;
  const days =
    (Date.parse(deadline + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) /
    86400000;
  return {
    days,
    label:
      days < 0
        ? "Overdue by " + Math.abs(days) + (days === -1 ? " day" : " days")
        : days === 0
          ? "Due today"
          : days + (days === 1 ? " day left" : " days left"),
    tone: days >= 7 ? "safe" : days >= 3 ? "soon" : "urgent",
  };
}
