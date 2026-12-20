import type { FocusSession, SelfManageData } from "@/types/workspace";

export const emptySelfManage = (): SelfManageData => ({
  version: 1,
  groups: [],
  tasks: [],
  dailyMs: {},
});
export function dateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function shiftDay(day: string, offset: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + offset);
  return dateKey(d);
}
export function dateLabel(day: string) {
  return new Date(day + "T12:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
export function remainingMs(session: FocusSession, now = Date.now()) {
  return Math.max(
    0,
    session.remainingMs -
      (session.startedAt === null ? 0 : Math.max(0, now - session.startedAt)),
  );
}
export function formatTimer(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return (
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0")
  );
}
export function formatStudy(ms: number) {
  const minutes = Math.floor(ms / 60000);
  return minutes < 60
    ? minutes + "m"
    : Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}
export function startSession(minutes: number, now = Date.now()): FocusSession {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720)
    throw Error("Choose 1–720 minutes.");
  return {
    durationMs: minutes * 60000,
    remainingMs: minutes * 60000,
    startedAt: now,
    earnedMs: {},
  };
}
// Capture elapsed focus once, excluding paused intervals, capped at the target.
// Split at local midnight so a late-night session counts on the right days.
export function pauseSession(
  session: FocusSession,
  now = Date.now(),
): FocusSession {
  if (session.startedAt === null) return session;
  const earnedMs = { ...session.earnedMs };
  const elapsed = Math.min(
    session.remainingMs,
    Math.max(0, now - session.startedAt),
  );
  let cursor = session.startedAt;
  const end = cursor + elapsed;
  while (cursor < end) {
    const day = dateKey(new Date(cursor));
    const midnight = new Date(cursor);
    midnight.setHours(24, 0, 0, 0);
    const next = Math.min(end, midnight.getTime());
    earnedMs[day] = (earnedMs[day] || 0) + next - cursor;
    cursor = next;
  }
  return {
    ...session,
    startedAt: null,
    remainingMs: session.remainingMs - elapsed,
    earnedMs,
  };
}
export function finishSession(
  data: SelfManageData,
  session: FocusSession,
  now = Date.now(),
): SelfManageData {
  const { earnedMs } = pauseSession(session, now);
  const dailyMs = { ...data.dailyMs };
  for (const [day, ms] of Object.entries(earnedMs))
    if (ms > 0) dailyMs[day] = (dailyMs[day] || 0) + ms;
  return { ...data, dailyMs };
}
export function studyStats(data: SelfManageData, today = dateKey()) {
  const result = { today: 0, month: 0, year: 0 };
  for (const [day, ms] of Object.entries(data.dailyMs)) {
    if (day === today) result.today += ms;
    if (day.startsWith(today.slice(0, 7))) result.month += ms;
    if (day.startsWith(today.slice(0, 4))) result.year += ms;
  }
  return result;
}
