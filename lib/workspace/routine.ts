import type {
  RoutineData,
  RoutineDraft,
  RoutineKind,
  RoutineVersion,
  RoutineTiming,
} from "@/types/workspace";

export const EMPTY_ROUTINE: RoutineData = { versions: [], done: {} };
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const WEEKEND = [0, 6];
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const routineDay = (day: string) =>
  new Date(day + "T00:00:00Z").getUTCDay();
export function routineDays(kind: RoutineKind, days: number[]) {
  return kind === "weekdays"
    ? [...WEEKDAYS]
    : kind === "weekend"
      ? [...WEEKEND]
      : [...new Set(days)].sort();
}
export function dayOffset(day: string, n: number) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function monthStart(day: string, n = 0) {
  const d = new Date(day.slice(0, 7) + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export function weekStart(day: string) {
  return dayOffset(day, -((routineDay(day) + 6) % 7));
}
export function routineTime(minutes: number) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0")
  );
}
// Duration is a manually checked goal, not elapsed Focus Timer time.
export function routineDuration(minutes: number) {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return (
    [h ? h + "h" : "", m ? m + "m" : ""].filter(Boolean).join(" ") + " / day"
  );
}
export function routineTimeLabel(v: RoutineTiming) {
  return v.durationMinutes !== undefined
    ? routineDuration(v.durationMinutes)
    : routineTime(v.start) + " – " + routineTime(v.end);
}
function validTiming(v: RoutineTiming) {
  return v.durationMinutes !== undefined
    ? Number.isInteger(v.durationMinutes) &&
        v.durationMinutes >= 1 &&
        v.durationMinutes <= 1440 &&
        v.start === undefined &&
        v.end === undefined
    : Number.isInteger(v.start) &&
        Number.isInteger(v.end) &&
        v.start >= 0 &&
        v.end <= 1440 &&
        v.end > v.start;
}
export function applies(v: RoutineVersion, day: string) {
  return (
    v.from <= day &&
    (v.until === null || day < v.until) &&
    v.days.includes(routineDay(day))
  );
}
const sortTime = (a: RoutineVersion, b: RoutineVersion) =>
  (a.start ?? 1441) - (b.start ?? 1441) || a.title.localeCompare(b.title);
export const routinesOn = (data: RoutineData, day: string) =>
  data.versions.filter((v) => applies(v, day)).sort(sortTime);
export const activeRoutines = (data: RoutineData) =>
  data.versions.filter((v) => v.until === null).sort(sortTime);
export function validDraft(d: RoutineDraft) {
  return (
    !!d.title.trim() &&
    d.title.length <= 300 &&
    d.note.length <= 500 &&
    ["weekdays", "weekend", "specific"].includes(d.kind) &&
    routineDays(d.kind, d.days).length > 0 &&
    routineDays(d.kind, d.days).every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 6,
    ) &&
    validTiming(d)
  );
}
// A change takes effect today, with yesterday and all earlier days preserved.
export function changeRoutine(
  data: RoutineData,
  day: string,
  key: string,
  draft: RoutineDraft | null,
  editing: boolean,
): RoutineData {
  const versions = [...data.versions];
  const old = versions.find((v) => v.id === key && v.until === null);
  if ((editing && !old) || (!editing && versions.some((v) => v.id === key)))
    throw Error("Schedule changed. Reopen the schedule and try again.");
  if (old && old.from > day)
    throw Error("Check your device date before editing this schedule.");
  if (Object.keys(data.done).some((d) => d > day && data.done[d].includes(key)))
    throw Error(
      "This schedule has later completion records. Check your device date.",
    );
  if (draft && !validDraft(draft))
    throw Error("Enter a title, day and valid time range or daily duration.");
  if (old) {
    const i = versions.indexOf(old);
    if (old.from === day) versions.splice(i, 1);
    else versions[i] = { ...old, until: day };
  }
  if (draft)
    versions.push({
      title: draft.title.trim(),
      kind: draft.kind,
      days: routineDays(draft.kind, draft.days),
      ...(draft.durationMinutes !== undefined
        ? { durationMinutes: draft.durationMinutes }
        : { start: draft.start, end: draft.end }),
      category: draft.category,
      note: draft.note.trim(),
      id: key,
      from: day,
      until: null,
    });
  const done = { ...data.done };
  if (
    done[day]?.includes(key) &&
    (!versions.some((v) => v.id === key && applies(v, day)) ||
      // A different flexible goal must be checked again today.
      (old && draft && old.durationMinutes !== draft.durationMinutes))
  ) {
    const marks = done[day].filter((id) => id !== key);
    if (marks.length) done[day] = marks;
    else delete done[day];
  }
  return { versions, done };
}
export function markRoutine(
  data: RoutineData,
  day: string,
  key: string,
): RoutineData {
  if (!routinesOn(data, day).some((v) => v.id === key))
    throw Error("This activity is not scheduled today.");
  const done = { ...data.done };
  const marks = done[day] ?? [];
  const next = marks.includes(key)
    ? marks.filter((id) => id !== key)
    : [...marks, key];
  if (next.length) done[day] = next;
  else delete done[day];
  return { ...data, done };
}
export const percentage = (done: number, total: number) =>
  total ? Math.round((done / total) * 100) : 0;
export function routineReport(
  data: RoutineData,
  start: string,
  end: string,
  today: string,
) {
  const days: {
    date: string;
    planned: number;
    done: number;
    missed: number;
    remaining: number;
    items: { item: RoutineVersion; done: boolean }[];
  }[] = [];
  const stats = new Map<
    string,
    {
      id: string;
      title: string;
      total: number;
      done: number;
      missed: number;
      remaining: number;
    }
  >();
  for (
    let date = start;
    date < end && date <= today;
    date = dayOffset(date, 1)
  ) {
    const marks = new Set(data.done[date] ?? []);
    const items = routinesOn(data, date).map((item) => ({
      item,
      done: marks.has(item.id),
    }));
    const done = items.filter((v) => v.done).length;
    const missed = date < today ? items.length - done : 0;
    const remaining = date === today ? items.length - done : 0;
    days.push({ date, planned: items.length, done, missed, remaining, items });
    for (const { item, done } of items) {
      const stat = stats.get(item.id) ?? {
        id: item.id,
        title: item.title,
        total: 0,
        done: 0,
        missed: 0,
        remaining: 0,
      };
      stat.title = item.title;
      stat.total++;
      if (done) stat.done++;
      else if (date < today) stat.missed++;
      else stat.remaining++;
      stats.set(item.id, stat);
    }
  }
  const totals = days.reduce(
    (a, d) => ({
      planned: a.planned + d.planned,
      done: a.done + d.done,
      missed: a.missed + d.missed,
      remaining: a.remaining + d.remaining,
    }),
    { planned: 0, done: 0, missed: 0, remaining: 0 },
  );
  const activities = [...stats.values()].sort(
    (a, b) =>
      percentage(b.done, b.total) - percentage(a.done, a.total) ||
      a.title.localeCompare(b.title),
  );
  return { days, totals, activities };
}
