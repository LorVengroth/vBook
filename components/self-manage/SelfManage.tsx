"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import StyledDropdown from "@/components/ui/StyledDropdown";
import TaskDatePicker from "./TaskDatePicker";
import ProblemTree from "./ProblemTree";
import ImprovementPanel from "./ImprovementPanel";
import LifeGoalsPanel from "./LifeGoalsPanel";
import { SchedulePanel, TrackingPanel, ActivityProgress } from "./RoutinePanel";
import {
  EMPTY_ROUTINE,
  routinesOn,
  routineProgress,
  routineElapsed,
  routineTimeLabel,
} from "@/lib/workspace/routine";
import { calendarDate, deadlineCountdown } from "@/lib/workspace/task-calendar";
import type { SelfTask, TaskGroup } from "@/types/workspace";
import {
  dateKey,
  dateLabel,
  shiftDay,
  formatStudy,
  formatTimer,
  remainingMs,
  calendarStudy,
  studyYears,
} from "@/lib/workspace/self-manage";
import {
  desktopAlertState,
  enableDesktopAlerts,
  disableDesktopAlerts,
  testDesktopAlert,
  type DesktopAlertState,
} from "@/lib/workspace/focus-notifications";

function useClock(active: boolean, delay = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const tick = setInterval(() => setNow(Date.now()), delay);
    return () => clearInterval(tick);
  }, [active, delay]);
  return now;
}
export function FocusIndicator() {
  const s = useWorkspace();
  const session = s.focusSession;
  const now = useClock(!!session && session.startedAt !== null);
  if (!session && !s.focusFinished) return null;
  return (
    <button
      type="button"
      onClick={() => s.openSelfManage()}
      className={"sm-focus-chip" + (s.focusFinished ? " done" : "")}
      aria-label={
        s.focusFinished
          ? "Focus complete. Open Self Manage."
          : "Open active focus timer"
      }
      title={
        s.focusFinished
          ? "Focus complete! Time for a break."
          : "Open focus timer"
      }
    >
      <span aria-hidden="true">{s.focusFinished ? "✓" : "◷"}</span>
      <span>
        {session
          ? formatTimer(remainingMs(session, now)) +
            (session.startedAt === null ? " · Paused" : "")
          : "Focus complete"}
      </span>
    </button>
  );
}
type Editor = {
  kind: "task" | "group";
  id?: string;
  title: string;
  deadline: string;
  groupId: string;
};
// One shared local date for all task and group badges. No per-task timers.
function useLocalToday() {
  const [today, setToday] = useState(() => dateKey());
  useEffect(() => {
    const refresh = () => setToday(dateKey());
    refresh();
    const tick = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}
function Tasks() {
  const s = useWorkspace();
  const today = useLocalToday();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [closed, setClosed] = useState<string[]>([]);
  const { groups, tasks } = s.selfManage;
  const pending = tasks.length;
  useEffect(() => {
    setEditor((current) => {
      if (!current) return current;
      if (
        current.id &&
        !(current.kind === "task" ? tasks : groups).some(
          (item) => item.id === current.id,
        )
      )
        return null;
      if (
        current.groupId &&
        !groups.some((group) => group.id === current.groupId)
      )
        return null;
      return current;
    });
  }, [tasks, groups]);
  const openTask = (groupId = "", task?: SelfTask) =>
    setEditor({
      kind: "task",
      id: task?.id,
      title: task?.title ?? "",
      deadline:
        task?.deadline ??
        groups.find((g) => g.id === task?.groupId)?.deadline ??
        today,
      groupId: task?.groupId ?? groupId,
    });
  const openGroup = (group?: TaskGroup) =>
    setEditor({
      kind: "group",
      id: group?.id,
      title: group?.title ?? "",
      deadline: group?.deadline ?? today,
      groupId: "",
    });
  const validEditor =
    !!editor?.title.trim() &&
    (editor.kind === "task" && editor.groupId
      ? groups.some((g) => g.id === editor.groupId)
      : !!calendarDate(editor.deadline));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!editor || !s.canEdit || !validEditor) return;
    const ok =
      editor.kind === "group"
        ? s.saveTaskGroup(
            { title: editor.title, deadline: editor.deadline },
            editor.id,
          )
        : s.saveTask(
            {
              title: editor.title,
              groupId: editor.groupId || null,
              deadline: editor.groupId ? null : editor.deadline,
            },
            editor.id,
          );
    if (ok) setEditor(null);
  };
  const deadline = (day: string) => {
    const countdown = deadlineCountdown(day, today);
    return (
      <span
        className={
          "sm-deadline" + (countdown && countdown.days <= 0 ? " overdue" : "")
        }
      >
        <time dateTime={day}>{dateLabel(day)}</time>
        {countdown && (
          <span className={"sm-deadline-badge " + countdown.tone}>
            {countdown.label}
          </span>
        )}
      </span>
    );
  };
  const taskRow = (task: SelfTask, individual = false) => (
    <div className="sm-task-row" key={task.id}>
      <input
        type="checkbox"
        checked={false}
        disabled={!s.canEdit}
        aria-label={"Complete and remove " + task.title}
        onChange={() => s.completeTask(task.id)}
      />
      <div className="sm-task-text">
        <span>{task.title}</span>
        {individual && task.deadline && deadline(task.deadline)}
      </div>
      <button
        type="button"
        className="sm-icon-btn"
        title="Edit task"
        aria-label={"Edit " + task.title}
        disabled={!s.canEdit}
        onClick={() => openTask("", task)}
      >
        <Icon name="rename" size={14} />
      </button>
    </div>
  );
  const ordered: (
    { kind: "group"; item: TaskGroup } | { kind: "task"; item: SelfTask }
  )[] = [
    ...groups.map((item) => ({ kind: "group" as const, item })),
    ...tasks
      .filter((t) => !t.groupId)
      .map((item) => ({ kind: "task" as const, item })),
  ];
  ordered.sort((a, b) =>
    (a.item.deadline ?? "").localeCompare(b.item.deadline ?? ""),
  );
  return (
    <section className="sm-card sm-tasks">
      <div className="sm-card-head">
        <h2>
          <span className="sm-task-heading-icon">
            <Icon name="check" size={17} />
          </span>{" "}
          Tasks <small>{pending} pending</small>
        </h2>
        <div className="sm-actions">
          <button
            type="button"
            className="sm-btn primary"
            disabled={!s.canEdit}
            onClick={() => openTask()}
          >
            + Task
          </button>
          <button
            type="button"
            className="sm-btn"
            disabled={!s.canEdit}
            onClick={() => openGroup()}
          >
            + Group
          </button>
        </div>
      </div>
      {editor && (
        <form
          className="sm-editor"
          key={editor.kind + ":" + (editor.id ?? "new")}
          onSubmit={submit}
        >
          <div className="sm-editor-head">
            <h3>
              {editor.id ? "Edit" : "New"}{" "}
              {editor.kind === "task" ? "task" : "deadline group"}
            </h3>
            <button
              type="button"
              className="sm-icon-btn"
              aria-label="Close editor"
              onClick={() => setEditor(null)}
            >
              <Icon name="close" size={17} />
            </button>
          </div>
          <label>
            {editor.kind === "task" ? "Task" : "Group name"}
            <input
              autoFocus
              required
              maxLength={300}
              value={editor.title}
              placeholder={
                editor.kind === "task" ? "What must I do?" : "Group name"
              }
              onChange={(e) => setEditor({ ...editor, title: e.target.value })}
            />
          </label>
          {editor.kind === "task" && (
            <div className="sm-editor-field">
              <span>Deadline group</span>
              <StyledDropdown
                label="Deadline group"
                value={editor.groupId}
                options={[
                  ["", "Individual deadline"],
                  ...groups.map((g) => [g.id, g.title] as const),
                ]}
                onChange={(groupId) => setEditor({ ...editor, groupId })}
                className="sm-group-dropdown"
                menuClassName="sm-history-menu"
                menuMinWidth={160}
                menuMaxHeight={280}
                disabled={!s.canEdit}
              />
            </div>
          )}
          {(editor.kind === "group" || !editor.groupId) && (
            <TaskDatePicker
              value={editor.deadline}
              onChange={(deadline) => setEditor({ ...editor, deadline })}
              disabled={!s.canEdit}
            />
          )}
          {editor.kind === "task" &&
            editor.groupId &&
            groups.find((g) => g.id === editor.groupId) && (
              <p className="sm-muted">
                Shared deadline:{" "}
                {dateLabel(
                  groups.find((g) => g.id === editor.groupId)!.deadline,
                )}
              </p>
            )}
          <div className="sm-actions">
            <button
              type="button"
              className="sm-btn"
              onClick={() => setEditor(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sm-btn primary"
              disabled={!s.canEdit || !validEditor}
            >
              {editor.id ? "Save changes" : "Create"}
            </button>
          </div>
        </form>
      )}
      <div className="sm-task-list">
        {!ordered.length && (
          <div className="sm-empty">
            <Icon name="check" size={23} />
            <strong>No pending tasks</strong>
            <span>Add a task or create a shared deadline group.</span>
          </div>
        )}
        {ordered.map((entry) => {
          if (entry.kind === "task")
            return (
              <div key={entry.item.id} className="sm-group sm-standalone">
                {taskRow(entry.item, true)}
              </div>
            );
          const group = entry.item;
          const items = tasks.filter((t) => t.groupId === group.id);
          const expanded = !closed.includes(group.id);
          return (
            <div className="sm-group" key={group.id}>
              <div className="sm-group-head">
                <button
                  type="button"
                  className="sm-collapse"
                  aria-expanded={expanded}
                  onClick={() =>
                    setClosed(
                      expanded
                        ? [...closed, group.id]
                        : closed.filter((id) => id !== group.id),
                    )
                  }
                >
                  <Icon
                    name={expanded ? "down" : "right"}
                    className="sm-chevron"
                    size={17}
                    stroke={1.9}
                  />
                  <Icon name="folder" color="#fbbf24" size={18} />
                  <strong>{group.title}</strong>
                </button>
                {deadline(group.deadline)}
                <div className="sm-actions compact">
                  <button
                    type="button"
                    className="sm-icon-btn"
                    title="Add task to group"
                    aria-label={"Add task to " + group.title}
                    disabled={!s.canEdit}
                    onClick={() => openTask(group.id)}
                  >
                    <Icon name="plus" size={15} />
                  </button>
                  <button
                    type="button"
                    className="sm-icon-btn"
                    title="Edit deadline group"
                    aria-label={"Edit group " + group.title}
                    disabled={!s.canEdit}
                    onClick={() => openGroup(group)}
                  >
                    <Icon name="rename" size={14} />
                  </button>
                  <button
                    type="button"
                    className="sm-icon-btn danger"
                    title="Delete group"
                    aria-label={"Delete group " + group.title}
                    disabled={!s.canEdit}
                    onClick={() => s.deleteTaskGroup(group.id)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
              {expanded &&
                (items.length ? (
                  items.map((t) => taskRow(t))
                ) : (
                  <div className="sm-group-empty">
                    No pending tasks in this group.
                  </div>
                ))}
            </div>
          );
        })}
      </div>
      <p className="sm-footnote">
        Complete a task to remove it from your pending list.
      </p>
    </section>
  );
}
function DesktopAlerts() {
  const [state, setState] = useState<DesktopAlertState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const refresh = () => setState(desktopAlertState());
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const toggle = async () => {
    setMessage("");
    if (state === "on") {
      setState(disableDesktopAlerts());
      return;
    }
    setBusy(true);
    try {
      const next = await enableDesktopAlerts();
      setState(next);
      if (next === "off")
        setMessage(
          "Notification permission is needed. Please allow it in your browser.",
        );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sm-desktop-alerts">
      <div className="sm-desktop-alert-row">
        <div className="sm-desktop-alert-label">
          <span className={"sm-alert-dot" + (state === "on" ? " on" : "")} />
          <span>Silent desktop alerts</span>
        </div>
        <div className="sm-actions compact">
          <button
            type="button"
            className={
              "sm-btn sm-alert-toggle" + (state === "on" ? " enabled" : "")
            }
            aria-label={
              state === "on"
                ? "Disable silent desktop alerts"
                : "Enable silent desktop alerts"
            }
            aria-pressed={state === "on"}
            disabled={
              busy ||
              state === null ||
              state === "unsupported" ||
              state === "blocked"
            }
            onClick={() => void toggle()}
          >
            {busy
              ? "Allow…"
              : state === "on"
                ? "On"
                : state === "blocked"
                  ? "Blocked"
                  : state === "unsupported"
                    ? "Unavailable"
                    : state === null
                      ? "Checking…"
                      : "Enable"}
          </button>
          {state === "on" && (
            <button
              type="button"
              className="sm-btn sm-alert-toggle"
              onClick={() =>
                setMessage(
                  testDesktopAlert()
                    ? "Test notification requested. Check your desktop."
                    : "Desktop alerts could not be shown. Check browser and system settings.",
                )
              }
            >
              Test
            </button>
          )}
        </div>
      </div>
      {(state === "blocked" || state === "unsupported" || message) && (
        <p className="sm-muted sm-alert-message" role="status">
          {message ||
            (state === "blocked"
              ? "Allow notifications in this site's browser settings."
              : "Desktop notifications are unavailable here. In-app alerts still work.")}
        </p>
      )}
    </div>
  );
}
function FocusTimer({ today }: { today: string }) {
  const s = useWorkspace();
  const [minutes, setMinutes] = useState(30);
  const [custom, setCustom] = useState(false);
  const [chosen, setChosen] = useState("");
  const session = s.focusSession;
  const routine = s.selfManage.routine ?? EMPTY_ROUTINE;
  const activities = routinesOn(routine, today);
  const selectedId = session
    ? (session.routineId ?? "")
    : activities.some((v) => v.id === chosen)
      ? chosen
      : "";
  const activity = activities.find((v) => v.id === selectedId);
  const options: (readonly [string, string, string?])[] = [
    ["", "Free Focus", "No scheduled activity"],
    ...activities.map((v) => {
      const done = routine.done[today]?.includes(v.id);
      const p = routineProgress(routine, today, v);
      return [
        v.id,
        v.title,
        v.durationMinutes !== undefined
          ? p.remaining === 0
            ? "Goal reached"
            : routineElapsed(p.remaining, true) + " remaining"
          : (done ? "Done · " : "") + routineTimeLabel(v),
      ] as const;
    }),
  ];
  if (session?.routineId && !activity)
    options.push([
      session.routineId,
      session.routineTitle ?? "Scheduled activity",
      "Not scheduled today",
    ]);
  const now = useClock(!!session && session.startedAt !== null);
  const total = session?.durationMs ?? Math.max(0, minutes * 60000);
  const left = session ? remainingMs(session, now) : total;
  const progress =
    total > 0 ? Math.max(0, Math.min(100, (left / total) * 100)) : 0;
  return (
    <section className="sm-card sm-focus">
      <div className="sm-card-head">
        <h2>
          <span className="sm-heading-icon">◷</span> Focus Timer
        </h2>
      </div>
      <div className="sm-focus-activity">
        <span className="sm-focus-activity-label">Focus on activity</span>
        <StyledDropdown
          label="Focus on activity"
          value={selectedId}
          options={options}
          onChange={setChosen}
          disabled={!!session || !s.canEdit}
          className="sm-focus-activity-dropdown"
          menuClassName="sm-history-menu sm-focus-activity-menu"
          menuMinWidth={215}
          menuMaxHeight={332}
        />
        {activity && (
          <ActivityProgress data={routine} day={today} item={activity} />
        )}
        {session?.routineId && !activity && (
          <small className="sm-muted">
            Not scheduled today; only eligible days receive activity credit.
          </small>
        )}
      </div>
      <div className="sm-presets" aria-label="Focus duration">
        {[10, 20, 30, 60].map((m) => (
          <button
            type="button"
            key={m}
            className={
              "sm-btn" +
              (!custom &&
              (session ? session.durationMs / 60000 === m : minutes === m)
                ? " primary"
                : "")
            }
            disabled={!!session || !s.canEdit}
            onClick={() => {
              setMinutes(m);
              setCustom(false);
            }}
          >
            {m}m
          </button>
        ))}
        <button
          type="button"
          className={
            "sm-btn" +
            (custom ||
            (!!session &&
              ![10, 20, 30, 60].includes(session.durationMs / 60000))
              ? " primary"
              : "")
          }
          disabled={!!session || !s.canEdit}
          onClick={() => setCustom(true)}
        >
          Custom
        </button>
      </div>
      {custom && !session && (
        <label className="sm-custom">
          Minutes
          <input
            aria-label="Custom focus minutes"
            type="number"
            min={1}
            max={720}
            step={1}
            value={minutes || ""}
            onChange={(e) => setMinutes(Number(e.target.value))}
          />
        </label>
      )}
      <div
        className="sm-ring"
        style={{
          background:
            "conic-gradient(#818cf8 " +
            progress +
            "%, rgba(100,116,139,.20) 0)",
        }}
      >
        <div className="sm-ring-inner">
          <span className="sm-time" role="timer">
            {formatTimer(left)}
          </span>
          <span className="sm-muted">
            {session
              ? session.startedAt === null
                ? "Paused"
                : "Focusing"
              : "Ready to focus"}
          </span>
        </div>
      </div>
      {session ? (
        <div className="sm-actions sm-timer-actions">
          <button
            type="button"
            className="sm-btn primary"
            disabled={!s.canEdit}
            onClick={() =>
              session.startedAt === null ? s.resumeFocus() : s.pauseFocus()
            }
          >
            {session.startedAt === null ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="sm-btn"
            disabled={!s.canEdit}
            onClick={() => s.endFocus()}
          >
            Stop &amp; save
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="sm-btn primary sm-start"
          disabled={
            !s.canEdit ||
            minutes < 1 ||
            minutes > 720 ||
            !Number.isInteger(minutes)
          }
          onClick={() => s.startFocus(minutes, selectedId || undefined)}
        >
          ▷ Start Focus
        </button>
      )}
      <p className="sm-muted sm-focus-credit">
        {selectedId
          ? "Saved focus time counts toward this activity."
          : "Free Focus · saved to Learning Statistics only."}
      </p>
      <p className="sm-muted">
        {session ? session.durationMs / 60000 : minutes}-minute session
      </p>
      {s.focusFinished && (
        <div className="sm-complete" role="status">
          <Icon name="check" color="#34d399" size={18} />
          <span>Focus complete! Time for a break.</span>
          <button
            type="button"
            className="sm-icon-btn"
            aria-label="Dismiss focus alert"
            onClick={() => s.dismissFocusNotice()}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      <DesktopAlerts />
    </section>
  );
}
function Statistics() {
  const s = useWorkspace();
  const now = useClock(true, 30000);
  const today = dateKey(new Date(now));
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const [selection, setSelection] = useState<{
    year: number;
    month: number;
  } | null>(null);
  const [range, setRange] = useState<"week" | "month" | "year">("month");
  const years = studyYears(s.selfManage, currentYear);
  // If a recovery or pull removes the selected year's data, return to today.
  const selectedPeriod =
    selection && years.includes(selection.year) ? selection : null;
  const year = selectedPeriod?.year ?? currentYear;
  const month = selectedPeriod?.month ?? currentMonth;
  const monthName = (m: number) =>
    new Date(2000, m - 1, 1).toLocaleDateString(undefined, { month: "long" });
  const report = calendarStudy(s.selfManage, year, month);
  const days =
    range === "year"
      ? report.months
      : range === "month"
        ? report.days
        : Array.from({ length: 7 }, (_, i) => {
            const day = shiftDay(today, i - 6);
            return {
              key: day,
              label: new Date(day + "T12:00:00").toLocaleDateString(undefined, {
                weekday: "short",
              }),
              total: s.selfManage.dailyMs[day] || 0,
            };
          });
  const step = Math.max(
    1,
    Math.ceil(Math.max(...days.map((d) => d.total)) / 3600000 / 4),
  );
  const max = step * 4 * 3600000;
  const periodLabel =
    range === "year"
      ? year + " · Monthly focus"
      : range === "month"
        ? monthName(month) + " " + year + " · Daily focus"
        : "Last 7 days";
  const selectRange = (next: "week" | "month" | "year") => {
    if (next === "week") setSelection(null);
    setRange(next);
  };
  return (
    <section className="sm-card sm-stats">
      <div className="sm-card-head">
        <h2>
          <span className="sm-heading-icon">▥</span> Learning Statistics
        </h2>
        <div className="sm-presets" aria-label="Chart range">
          {(
            [
              ["week", "7 days"],
              ["month", "Month"],
              ["year", "Year"],
            ] as const
          ).map(([r, label]) => (
            <button
              type="button"
              key={r}
              className={"sm-btn" + (r === range ? " primary" : "")}
              aria-pressed={r === range}
              onClick={() => selectRange(r)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="sm-history-controls">
        <div className="sm-history-field">
          <span className="sm-history-label">Month</span>
          <StyledDropdown
            label="Statistics month"
            value={String(month)}
            className="sm-history-dropdown sm-month-dropdown"
            menuClassName="sm-history-menu"
            menuMinWidth={164}
            menuMaxHeight={480}
            options={Array.from(
              { length: 12 },
              (_, i) => [String(i + 1), monthName(i + 1)] as const,
            )}
            onChange={(value) => {
              setSelection({ year, month: Number(value) });
              setRange("month");
            }}
          />
        </div>
        <div className="sm-history-field">
          <span className="sm-history-label">Year</span>
          <StyledDropdown
            label="Statistics year"
            value={String(year)}
            className="sm-history-dropdown sm-year-dropdown"
            menuClassName="sm-history-menu"
            menuMinWidth={112}
            menuMaxHeight={340}
            options={years.map((y) => [String(y), String(y)] as const)}
            onChange={(value) => {
              setSelection({ year: Number(value), month });
              if (range === "week") setRange("year");
            }}
          />
        </div>
        <button
          type="button"
          className="sm-btn sm-history-reset"
          onClick={() => {
            setSelection(null);
            setRange("month");
          }}
        >
          Current month
        </button>
      </div>
      <div className="sm-stat-layout">
        <div className="sm-stat-cards">
          {(
            [
              [
                "Today",
                s.selfManage.dailyMs[today] || 0,
                "today",
                dateLabel(today),
              ],
              [
                year === currentYear && month === currentMonth
                  ? "This Month"
                  : monthName(month),
                report.monthTotal,
                "month",
                monthName(month) + " " + year,
              ],
              [
                year === currentYear ? "This Year" : String(year),
                report.yearTotal,
                "year",
                String(year),
              ],
            ] as const
          ).map(([label, ms, key, period]) => (
            <div key={key} className={"sm-stat " + key}>
              <span>{label}</span>
              <strong>{formatStudy(ms)}</strong>
              <small>{period}</small>
            </div>
          ))}
        </div>
        <div className="sm-report-chart">
          <h3>{periodLabel}</h3>
          <div className="sm-chart" role="group" aria-label={periodLabel}>
            <div className="sm-axis" aria-hidden="true">
              {[4, 3, 2, 1, 0].map((v) => (
                <span key={v}>{step * v}h</span>
              ))}
            </div>
            <div className="sm-chart-plot">
              {days.map((d, i) => (
                <div
                  key={d.key}
                  className="sm-bar-column"
                  title={d.key + " · " + formatStudy(d.total)}
                >
                  <div className="sm-bar-track">
                    <div
                      className={
                        "sm-bar" +
                        ((
                          range === "year"
                            ? d.key === today.slice(0, 7)
                            : d.key === today
                        )
                          ? " current"
                          : "")
                      }
                      style={{ height: (d.total / max) * 100 + "%" }}
                      role="img"
                      aria-label={d.key + " " + formatStudy(d.total)}
                    />
                  </div>
                  <span className="sm-bar-label">
                    {range !== "month" ||
                    i === 0 ||
                    (i + 1) % 5 === 0 ||
                    i === days.length - 1
                      ? d.label
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {days.every((d) => d.total === 0) && (
            <p className="sm-muted sm-no-history">
              No focus time recorded for this period.
            </p>
          )}
        </div>
      </div>
      <p className="sm-footnote">
        Today shows the current day. Month and year cards show the selected
        calendar periods, including saved partial sessions.
      </p>
    </section>
  );
}
export default function SelfManage() {
  const s = useWorkspace();
  const today = useLocalToday();
  const [tab, setTab] = useState<
    "overview" | "schedule" | "tracking" | "problems" | "improvement" | "goals"
  >("overview");
  return (
    <div className="sm-dashboard">
      <div className="sm-dashboard-head">
        <h1>
          <span className="sm-title-icon">
            <Icon name="check" size={24} />
          </span>{" "}
          Self Manage
        </h1>
        <button
          type="button"
          className="sm-btn"
          onClick={() => s.closeSelfManage()}
          disabled={!s.canEdit}
        >
          <Icon name="left" size={15} /> Back to Notes
        </button>
      </div>
      <nav className="sm-routine-tabs" aria-label="Self Manage navigation">
        {(
          [
            ["overview", "Overview"],
            ["schedule", "Schedule"],
            ["tracking", "Tracking"],
            ["problems", "Problem Tree"],
            ["improvement", "Improvement"],
            ["goals", "Life Goals"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? "active" : ""}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            <span aria-hidden="true">
              {key === "overview" ? (
                "▦"
              ) : key === "schedule" ? (
                "▤"
              ) : key === "tracking" ? (
                "▥"
              ) : key === "improvement" ? (
                "↗"
              ) : key === "goals" ? (
                "◎"
              ) : (
                <Icon name="lock" size={15} />
              )}
            </span>
            {label}
          </button>
        ))}
      </nav>
      {tab === "overview" && (
        <>
          <div className="sm-main-grid">
            <Tasks />
            <FocusTimer today={today} />
          </div>
          <Statistics />
        </>
      )}
      {tab === "schedule" && (
        <SchedulePanel today={today} onTracking={() => setTab("tracking")} />
      )}
      {tab === "tracking" && <TrackingPanel today={today} />}
      {tab === "problems" && <ProblemTree onBack={() => setTab("overview")} />}
      {tab === "improvement" && <ImprovementPanel today={today} />}
      {tab === "goals" && <LifeGoalsPanel today={today} />}
    </div>
  );
}
