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
// A duration goal can be filled by manual logs or linked focus sessions.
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
export const MAX_ROUTINE_MS = 24 * 60 * 60000;
export function routineGoalMs(item: RoutineTiming) {
  return (item.durationMinutes ?? item.end! - item.start!) * 60000;
}
export function routineProgressMs(
  data: RoutineData,
  day: string,
  item: RoutineVersion,
) {
  const row = data.progressMs?.[day];
  if (row && Object.hasOwn(row, item.id)) return row[item.id];
  // A checked legacy duration means the goal was met, not that timer time was measured.
  return item.durationMinutes !== undefined && data.done[day]?.includes(item.id)
    ? routineGoalMs(item)
    : 0;
}
export function routineProgress(
  data: RoutineData,
  day: string,
  item: RoutineVersion,
) {
  const elapsed = routineProgressMs(data, day, item);
  const goal = routineGoalMs(item);
  const remaining = Math.max(0, goal - elapsed);
  return {
    elapsed,
    goal,
    remaining,
    rate:
      remaining === 0 ? 100 : Math.min(99, Math.round((elapsed / goal) * 100)),
  };
}
export function routineElapsed(ms: number, roundUp = false) {
  if (ms > 0 && ms < 60000 && !roundUp) return "<1m";
  const n = Math.max(
    0,
    roundUp ? Math.ceil(ms / 60000) : Math.floor(ms / 60000),
  );
  const h = Math.floor(n / 60),
    m = n % 60;
  return [h ? h + "h" : "", m ? m + "m" : ""].filter(Boolean).join(" ") || "0m";
}
function writeProgress(
  data: RoutineData,
  day: string,
  key: string,
  ms: number,
) {
  const rows = { ...data.progressMs };
  const row = { ...rows[day] };
  if (ms > 0) rows[day] = { ...row, [key]: ms };
  else {
    delete row[key];
    if (Object.keys(row).length) rows[day] = row;
    else delete rows[day];
  }
  return rows;
}
function withProgress(
  data: RoutineData,
  progressMs: NonNullable<RoutineData["progressMs"]>,
): RoutineData {
  const { progressMs: _previous, ...rest } = data;
  return Object.keys(progressMs).length ? { ...rest, progressMs } : rest;
}
function withMark(
  data: RoutineData,
  day: string,
  key: string,
  checked: boolean,
) {
  const done = { ...data.done };
  const ids = (done[day] ?? []).filter((id) => id !== key);
  if (checked) ids.push(key);
  if (ids.length) done[day] = ids;
  else delete done[day];
  return { ...data, done };
}
export function setRoutineProgress(
  data: RoutineData,
  day: string,
  key: string,
  ms: number,
): RoutineData {
  const item = routinesOn(data, day).find((v) => v.id === key);
  if (!item) throw Error("This activity is not scheduled on that day.");
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > MAX_ROUTINE_MS)
    throw Error("Enter a total between 0 minutes and 24 hours.");
  let next = withProgress(data, writeProgress(data, day, key, ms));
  if (item.durationMinutes !== undefined)
    next = withMark(next, day, key, ms >= routineGoalMs(item));
  return next;
}
export function addRoutineProgress(
  data: RoutineData,
  day: string,
  key: string,
  ms: number,
): RoutineData {
  const item = routinesOn(data, day).find((v) => v.id === key);
  if (!item) throw Error("This activity is not scheduled on that day.");
  if (!Number.isSafeInteger(ms) || ms <= 0)
    throw Error("Enter a positive duration.");
  return setRoutineProgress(
    data,
    day,
    key,
    routineProgressMs(data, day, item) + ms,
  );
}
// Credit only the dates on which the chosen routine actually exists. Keep
// Free Focus and unassigned dates in learning totals only.
export function creditRoutineFocus(
  data: RoutineData,
  key: string,
  earnedMs: Record<string, number>,
): RoutineData {
  let next = data;
  for (const [day, ms] of Object.entries(earnedMs)) {
    const item = routinesOn(next, day).find((v) => v.id === key);
    if (item && Number.isSafeInteger(ms) && ms > 0)
      next = setRoutineProgress(
        next,
        day,
        key,
        Math.min(MAX_ROUTINE_MS, routineProgressMs(next, day, item) + ms),
      );
  }
  return next;
}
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
  if (
    Object.keys(data.done).some((d) => d > day && data.done[d].includes(key)) ||
    Object.entries(data.progressMs ?? {}).some(
      ([d, row]) => d > day && Object.hasOwn(row, key),
    )
  )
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
  let next: RoutineData = { ...data, versions };
  const current = routinesOn(next, day).find((v) => v.id === key);
  const oldRow = data.progressMs?.[day];
  const explicit = oldRow && Object.hasOwn(oldRow, key) ? oldRow[key] : 0;
  if (!current) {
    next = withProgress(next, writeProgress(next, day, key, 0));
    next = withMark(next, day, key, false);
  } else if (old && old.durationMinutes !== current.durationMinutes) {
    // Never erase real logged time when a goal is revised. Re-evaluate the
    // new target; a legacy yes/no check is cleared because no time was logged.
    if (current.durationMinutes !== undefined)
      next = withMark(next, day, key, explicit >= routineGoalMs(current));
    else next = withMark(next, day, key, false);
  }
  return next;
}
export function markRoutine(
  data: RoutineData,
  day: string,
  key: string,
): RoutineData {
  const item = routinesOn(data, day).find((v) => v.id === key);
  if (!item) throw Error("This activity is not scheduled today.");
  const checked = !!data.done[day]?.includes(key);
  // Keep legacy yes/no completion behavior for callers. The modern duration
  // UI uses Add/Edit time instead of a checkbox.
  if (item.durationMinutes !== undefined)
    return setRoutineProgress(
      data,
      day,
      key,
      checked
        ? 0
        : Math.max(routineProgressMs(data, day, item), routineGoalMs(item)),
    );
  return withMark(data, day, key, !checked);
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
