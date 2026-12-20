"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import type { SelfTask, TaskGroup } from "@/types/workspace";
import {
  dateKey,
  dateLabel,
  shiftDay,
  formatStudy,
  formatTimer,
  remainingMs,
  studyStats,
} from "@/lib/workspace/self-manage";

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
function Tasks() {
  const s = useWorkspace();
  const today = dateKey();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [closed, setClosed] = useState<string[]>([]);
  const { groups, tasks } = s.selfManage;
  const pending = tasks.length;
  const openTask = (groupId = "", task?: SelfTask) =>
    setEditor({
      kind: "task",
      id: task?.id,
      title: task?.title ?? "",
      deadline: task?.deadline ?? today,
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!editor || !s.canEdit || !editor.title.trim()) return;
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
  const deadline = (day: string) => (
    <span
      className={
        "sm-deadline" +
        (day < today ? " overdue" : day === today ? " today" : "")
      }
    >
      {day < today ? "Overdue · " : day === today ? "Today · " : ""}
      <time dateTime={day}>{dateLabel(day)}</time>
    </span>
  );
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
          <span className="sm-heading-icon">✓</span> Tasks{" "}
          <small>{pending} pending</small>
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
        <form className="sm-editor" onSubmit={submit}>
          <h3>
            {editor.id ? "Edit" : "New"}{" "}
            {editor.kind === "task" ? "task" : "deadline group"}
          </h3>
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
            <label>
              Deadline group
              <select
                value={editor.groupId}
                onChange={(e) =>
                  setEditor({ ...editor, groupId: e.target.value })
                }
              >
                <option value="">Individual deadline</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(editor.kind === "group" || !editor.groupId) && (
            <label>
              Deadline{" "}
              <input
                required
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                value={editor.deadline}
                onChange={(e) =>
                  setEditor({ ...editor, deadline: e.target.value })
                }
              />
            </label>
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
              disabled={!s.canEdit}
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
                  <span className="sm-chevron" aria-hidden="true">
                    {expanded ? "⌄" : "›"}
                  </span>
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
                    onClick={() => {
                      setEditor(null);
                      s.deleteTaskGroup(group.id);
                    }}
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
      <p className="sm-footnote">Tick a task to finish and remove it.</p>
    </section>
  );
}
function FocusTimer() {
  const s = useWorkspace();
  const [minutes, setMinutes] = useState(30);
  const [custom, setCustom] = useState(false);
  const session = s.focusSession;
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
          onClick={() => s.startFocus(minutes)}
        >
          ▷ Start Focus
        </button>
      )}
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
    </section>
  );
}
function Statistics() {
  const s = useWorkspace();
  const now = useClock(true, 30000);
  const today = dateKey(new Date(now));
  const stats = studyStats(s.selfManage, today);
  const [range, setRange] = useState<"week" | "month" | "year">("week");
  const days = Array.from(
    { length: range === "week" ? 7 : range === "month" ? 30 : 12 },
    (_, i) => {
      if (range === "year") {
        const d = new Date(today + "T12:00:00");
        d.setDate(1);
        d.setMonth(d.getMonth() - (11 - i));
        const month = dateKey(d).slice(0, 7);
        return {
          key: month,
          label: d.toLocaleDateString(undefined, { month: "short" }),
          total: Object.entries(s.selfManage.dailyMs)
            .filter(([key]) => key.startsWith(month))
            .reduce((sum, [, ms]) => sum + ms, 0),
        };
      }
      const day = shiftDay(today, i - (range === "week" ? 6 : 29));
      const d = new Date(day + "T12:00:00");
      return {
        key: day,
        label:
          range === "week"
            ? d.toLocaleDateString(undefined, { weekday: "short" })
            : String(d.getDate()),
        total: s.selfManage.dailyMs[day] || 0,
      };
    },
  );
  const step = Math.max(
    1,
    Math.ceil(Math.max(...days.map((d) => d.total)) / 3600000 / 4),
  );
  const max = step * 4 * 3600000;
  return (
    <section className="sm-card sm-stats">
      <div className="sm-card-head">
        <h2>
          <span className="sm-heading-icon">▥</span> Learning Statistics
        </h2>
        <div className="sm-presets" aria-label="Chart range">
          {(["week", "month", "year"] as const).map((r) => (
            <button
              type="button"
              key={r}
              className={"sm-btn" + (r === range ? " primary" : "")}
              aria-pressed={r === range}
              onClick={() => setRange(r)}
            >
              {r === "week"
                ? "7 days"
                : r === "month"
                  ? "30 days"
                  : "12 months"}
            </button>
          ))}
        </div>
      </div>
      <div className="sm-stat-layout">
        <div className="sm-stat-cards">
          {(
            [
              ["Today", stats.today, "today"],
              ["This Month", stats.month, "month"],
              ["This Year", stats.year, "year"],
            ] as const
          ).map(([label, ms, key]) => (
            <div key={key} className={"sm-stat " + key}>
              <span>{label}</span>
              <strong>{formatStudy(ms)}</strong>
            </div>
          ))}
        </div>
        <div className="sm-chart">
          <div className="sm-axis" aria-hidden="true">
            {[4, 3, 2, 1, 0].map((v) => (
              <span key={v}>{step * v}h</span>
            ))}
          </div>
          <div className="sm-chart-plot" aria-label="Study time by date">
            {days.map((d, i) => (
              <div
                key={d.key}
                className="sm-bar-column"
                title={d.key + " · " + formatStudy(d.total)}
              >
                <div className="sm-bar-track">
                  <div
                    className={
                      "sm-bar" + (i === days.length - 1 ? " current" : "")
                    }
                    style={{ height: (d.total / max) * 100 + "%" }}
                    aria-label={d.key + " " + formatStudy(d.total)}
                  />
                </div>
                <span className="sm-bar-label">
                  {range !== "month" || i % 5 === 0 || i === days.length - 1
                    ? d.label
                    : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="sm-footnote">
        Completed focus time, including saved partial sessions. Chart shows
        rolling periods.
      </p>
    </section>
  );
}
export default function SelfManage() {
  const s = useWorkspace();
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
      <div className="sm-main-grid">
        <Tasks />
        <FocusTimer />
      </div>
      <Statistics />
    </div>
  );
}
