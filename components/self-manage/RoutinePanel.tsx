"use client";
import { useMemo, useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon, NotespaceIcon } from "@/components/ui/Icon";
import StyledDropdown from "@/components/ui/StyledDropdown";
import type {
  RoutineCategory,
  RoutineData,
  RoutineDraft,
  RoutineKind,
  RoutineVersion,
} from "@/types/workspace";
import { dateLabel } from "@/lib/workspace/self-manage";
import {
  EMPTY_ROUTINE,
  DAY_NAMES,
  activeRoutines,
  routinesOn,
  routineDays,
  routineTimeLabel,
  routineProgress,
  routineElapsed,
  routineProgressMs,
  MAX_ROUTINE_MS,
  validDraft,
  routineReport,
  percentage,
  dayOffset,
  monthStart,
  weekStart,
} from "@/lib/workspace/routine";

const KINDS = [
  ["weekdays", "Weekdays"],
  ["weekend", "Weekend"],
  ["specific", "Specific days"],
] as const;
const CATEGORIES = [
  ["study", "Study"],
  ["project", "Project"],
  ["class", "Class"],
  ["personal", "Personal"],
  ["break", "Break"],
] as const;
const CATEGORY_MARKS: Record<RoutineCategory, string> = {
  study: "▤",
  project: "◇",
  class: "▱",
  personal: "◎",
  break: "☕",
};
const pad = (n: number) => String(n).padStart(2, "0");
function DateText({ day }: { day: string }) {
  return <time dateTime={day}>{dateLabel(day)}</time>;
}
function TimeField({
  label,
  value,
  onChange,
  disabled,
  end = false,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  disabled: boolean;
  end?: boolean;
}) {
  const hour = Math.floor(value / 60),
    minute = value % 60;
  return (
    <div className="sm-editor-field">
      <span>{label}</span>
      <div className="sm-routine-time-fields">
        <StyledDropdown
          label={label + " hour"}
          value={String(hour)}
          options={Array.from(
            { length: end ? 25 : 24 },
            (_, i) => [String(i), pad(i)] as const,
          )}
          onChange={(v) => onChange(Number(v) * 60 + (v === "24" ? 0 : minute))}
          className="sm-group-dropdown"
          menuClassName="sm-history-menu"
          menuMinWidth={72}
          menuMaxHeight={235}
          disabled={disabled}
        />
        <span>:</span>
        <StyledDropdown
          label={label + " minute"}
          value={String(minute)}
          options={Array.from(
            { length: 60 },
            (_, i) => [String(i), pad(i)] as const,
          )}
          onChange={(v) => onChange(hour * 60 + Number(v))}
          className="sm-group-dropdown"
          menuClassName="sm-history-menu"
          menuMinWidth={72}
          menuMaxHeight={235}
          disabled={disabled || hour === 24}
        />
      </div>
    </div>
  );
}
// Compact glass stepper; editable by keyboard as well as +/-.
function DurationField({
  label,
  value,
  max,
  onChange,
  disabled,
  padded = false,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
  disabled: boolean;
  padded?: boolean;
}) {
  return (
    <div className="sm-editor-field">
      <span>{label}</span>
      <div className="sm-routine-stepper">
        <button
          type="button"
          disabled={disabled || value <= 0}
          aria-label={"Decrease " + label.toLowerCase()}
          onClick={() => onChange(Math.max(0, value - 1))}
        >
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          aria-label={label}
          disabled={disabled}
          value={padded ? pad(value) : String(value)}
          onChange={(e) => {
            const raw = e.target.value;
            if (/^\d{0,3}$/.test(raw)) onChange(Math.min(max, Number(raw)));
          }}
          onFocus={(e) => e.target.select()}
        />
        <button
          type="button"
          disabled={disabled || value >= max}
          aria-label={"Increase " + label.toLowerCase()}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          +
        </button>
      </div>
    </div>
  );
}
type EditorDraft = Omit<RoutineDraft, "start" | "end" | "durationMinutes"> & {
  timeType: "fixed" | "duration";
  start: number;
  end: number;
  durationMinutes: number;
};
function ScheduleEditor({
  initial,
  onClose,
}: {
  initial: RoutineVersion | null;
  onClose: () => void;
}) {
  const s = useWorkspace();
  const [draft, setDraft] = useState<EditorDraft>(() =>
    initial
      ? {
          title: initial.title,
          kind: initial.kind,
          days: [...initial.days],
          timeType:
            initial.durationMinutes !== undefined ? "duration" : "fixed",
          start: initial.start ?? 480,
          end: initial.end ?? 540,
          durationMinutes:
            initial.durationMinutes ?? initial.end! - initial.start!,
          category: initial.category,
          note: initial.note,
        }
      : {
          title: "",
          kind: "weekdays",
          days: [1, 2, 3, 4, 5],
          timeType: "fixed",
          start: 480,
          end: 540,
          durationMinutes: 60,
          category: "study",
          note: "",
        },
  );
  const update = (patch: Partial<EditorDraft>) =>
    setDraft((v) => ({ ...v, ...patch }));
  // Only save the active time type. Legacy fixed JSON is unchanged.
  const value: RoutineDraft = {
    title: draft.title,
    kind: draft.kind,
    days: draft.days,
    category: draft.category,
    note: draft.note,
    ...(draft.timeType === "duration"
      ? { durationMinutes: draft.durationMinutes }
      : { start: draft.start, end: draft.end }),
  };
  const hours = Math.floor(draft.durationMinutes / 60);
  const minutes = draft.durationMinutes % 60;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (
      initial &&
      activeRoutines(s.selfManage.routine ?? EMPTY_ROUTINE).find(
        (v) => v.id === initial.id,
      ) !== initial
    ) {
      // A pull or another edit may have changed this activity while its editor was open.
      onClose();
      return;
    }
    if (validDraft(value) && s.saveRoutine(value, initial?.id)) onClose();
  };
  return (
    <form className="sm-editor sm-routine-editor" onSubmit={submit}>
      <div className="sm-editor-head">
        <h3>{initial ? "Edit schedule" : "New schedule"}</h3>
        <button
          type="button"
          className="sm-icon-btn"
          onClick={onClose}
          aria-label="Close schedule editor"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="sm-editor-field">
        <span>Schedule type</span>
        <StyledDropdown
          label="Schedule type"
          leadingIcon={
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M7 3v4m10-4v4M3 10h18" />
            </svg>
          }
          className="sm-group-dropdown"
          menuClassName="sm-history-menu"
          options={KINDS}
          value={draft.kind}
          disabled={!s.canEdit}
          onChange={(v) =>
            update({
              kind: v as RoutineKind,
              days: routineDays(
                v as RoutineKind,
                v === "specific" ? [1] : draft.days,
              ),
            })
          }
        />
      </div>
      {draft.kind === "specific" && (
        <div className="sm-editor-field">
          <span>Repeat every</span>
          <div className="sm-routine-day-selector">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button
                type="button"
                disabled={!s.canEdit}
                key={d}
                aria-pressed={draft.days.includes(d)}
                className={
                  "sm-btn" + (draft.days.includes(d) ? " primary" : "")
                }
                onClick={() =>
                  update({
                    days: draft.days.includes(d)
                      ? draft.days.filter((n) => n !== d)
                      : [...draft.days, d],
                  })
                }
              >
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
        </div>
      )}
      <label>
        Activity
        <input
          autoFocus
          required
          maxLength={300}
          disabled={!s.canEdit}
          value={draft.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder="e.g. Study Spring Boot"
        />
      </label>
      <div className="sm-editor-field">
        <span>Time type</span>
        <div
          className="sm-routine-time-type"
          role="group"
          aria-label="Time type"
        >
          {(
            [
              ["fixed", "Fixed time"],
              ["duration", "Daily duration"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              disabled={!s.canEdit}
              className={"sm-btn" + (draft.timeType === key ? " primary" : "")}
              aria-pressed={draft.timeType === key}
              onClick={() => update({ timeType: key })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {draft.timeType === "fixed" ? (
        <>
          <div className="sm-routine-time-grid">
            <TimeField
              label="Start time"
              value={draft.start}
              onChange={(start) => update({ start })}
              disabled={!s.canEdit}
            />
            <TimeField
              label="End time"
              value={draft.end}
              onChange={(end) => update({ end })}
              disabled={!s.canEdit}
              end
            />
          </div>
          {draft.end <= draft.start && (
            <p className="sm-routine-error" role="status">
              End time must be after start time.
            </p>
          )}
        </>
      ) : (
        <>
          <div className="sm-routine-time-grid">
            <DurationField
              label="Hours"
              value={hours}
              max={24}
              onChange={(h) =>
                update({ durationMinutes: h * 60 + (h === 24 ? 0 : minutes) })
              }
              disabled={!s.canEdit}
            />
            <DurationField
              label="Minutes"
              value={minutes}
              max={59}
              padded
              onChange={(m) => update({ durationMinutes: hours * 60 + m })}
              disabled={!s.canEdit || hours === 24}
            />
          </div>
          {draft.durationMinutes === 0 ? (
            <p className="sm-routine-error" role="status">
              Choose at least 1 minute.
            </p>
          ) : (
            <p className="sm-routine-duration-hint">
              Complete anytime during the day. Log time manually or use Focus
              Timer to reach your goal.
            </p>
          )}
        </>
      )}
      <div className="sm-editor-field">
        <span>Category</span>
        <StyledDropdown
          label="Activity category"
          leadingIcon={<NotespaceIcon name="book" />}
          className="sm-group-dropdown"
          menuClassName="sm-history-menu"
          options={CATEGORIES}
          value={draft.category}
          disabled={!s.canEdit}
          onChange={(v) => update({ category: v as RoutineCategory })}
        />
      </div>
      <label>
        Note (optional)
        <textarea
          rows={2}
          maxLength={500}
          disabled={!s.canEdit}
          value={draft.note}
          onChange={(e) => update({ note: e.target.value })}
          placeholder="Add a short reminder..."
        />
      </label>
      {initial && (
        <p className="sm-muted">
          Changes apply from today. Previous days and today's logged time are
          kept if the activity still applies. A new duration goal is
          recalculated.
        </p>
      )}
      <div className="sm-actions">
        <button type="button" className="sm-btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className="sm-btn primary"
          disabled={!s.canEdit || !validDraft(value)}
        >
          {initial ? "Save changes" : "Create schedule"}
        </button>
      </div>
    </form>
  );
}
// Shared progress view for Schedule rows and the selected Focus activity.
export function ActivityProgress({
  data,
  day,
  item,
}: {
  data: RoutineData;
  day: string;
  item: RoutineVersion;
}) {
  const p = routineProgress(data, day, item);
  const flexible = item.durationMinutes !== undefined;
  return (
    <div className="sm-activity-progress">
      <strong>
        {routineElapsed(p.elapsed)}
        {flexible ? " / " + routineElapsed(p.goal) : " logged"}
      </strong>
      {flexible && (
        <>
          <div
            className="sm-activity-track"
            role="progressbar"
            aria-label={item.title + " progress"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={p.rate}
          >
            <span style={{ width: p.rate + "%" }} />
          </div>
          <span className="sm-activity-percent">{p.rate}%</span>
          <small className={p.remaining === 0 ? "reached" : ""}>
            {p.remaining === 0
              ? "Goal reached"
              : routineElapsed(p.remaining, true) + " remaining"}
          </small>
        </>
      )}
    </div>
  );
}
function RoutineLog({
  data,
  day,
  item,
}: {
  data: RoutineData;
  day: string;
  item: RoutineVersion;
}) {
  const s = useWorkspace();
  const elapsed = routineProgressMs(data, day, item);
  const [mode, setMode] = useState<"add" | "set" | null>(null);
  const [minutes, setMinutes] = useState(0);
  const hours = Math.floor(minutes / 60),
    remainingMinutes = minutes % 60;
  const maxAdd = Math.floor((MAX_ROUTINE_MS - elapsed) / 60000);
  const valid =
    mode === "set"
      ? minutes >= 0 && minutes <= 1440
      : minutes > 0 && minutes <= maxAdd;
  const open = (m: "add" | "set") => {
    setMode(m);
    setMinutes(
      m === "add" ? Math.min(30, maxAdd) : Math.floor(elapsed / 60000),
    );
  };
  return (
    <div className="sm-routine-log">
      <div className="sm-routine-log-head">
        <ActivityProgress data={data} day={day} item={item} />
        <div className="sm-actions compact">
          <button
            type="button"
            className="sm-btn sm-log-button"
            disabled={!s.canEdit || maxAdd <= 0}
            onClick={() => open("add")}
            aria-expanded={mode === "add"}
          >
            <Icon name="plus" size={14} /> Log time
          </button>
          {(elapsed > 0 || mode === "set") && (
            <button
              type="button"
              className="sm-icon-btn"
              title="Edit total logged time"
              aria-label={"Edit logged time for " + item.title}
              disabled={!s.canEdit}
              onClick={() => open("set")}
            >
              <Icon name="rename" size={14} />
            </button>
          )}
        </div>
      </div>
      {mode && (
        <form
          className="sm-routine-log-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && s.logRoutineTime(item.id, day, minutes, mode))
              setMode(null);
          }}
        >
          <div className="sm-log-fields">
            <DurationField
              label="Hours"
              value={hours}
              max={24}
              onChange={(h) =>
                setMinutes(h * 60 + (h === 24 ? 0 : remainingMinutes))
              }
              disabled={!s.canEdit}
            />
            <DurationField
              label="Minutes"
              value={remainingMinutes}
              max={59}
              padded
              onChange={(m) => setMinutes(hours * 60 + m)}
              disabled={!s.canEdit || hours === 24}
            />
          </div>
          <div className="sm-actions compact">
            <button
              type="button"
              className="sm-btn"
              onClick={() => setMode(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sm-btn primary"
              disabled={!s.canEdit || !valid}
            >
              {mode === "add" ? "Add time" : "Save total"}
            </button>
          </div>
          {mode === "set" && (
            <p className="sm-muted sm-log-note">
              Replace today's logged total. Set 0 to reset.
            </p>
          )}
          {!valid && (
            <p className="sm-routine-error sm-log-note">
              {mode === "add"
                ? "Choose 1 minute or more, within the remaining 24-hour daily limit."
                : "Choose 0–24 hours."}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
export function SchedulePanel({
  today,
  onTracking,
}: {
  today: string;
  onTracking: () => void;
}) {
  const s = useWorkspace();
  const data = s.selfManage.routine ?? EMPTY_ROUTINE;
  const [filter, setFilter] = useState<"today" | RoutineKind>("today");
  const [editor, setEditor] = useState<{
    initial: RoutineVersion | null;
  } | null>(null);
  const todays = useMemo(() => routinesOn(data, today), [data, today]);
  const rows =
    filter === "today"
      ? todays
      : activeRoutines(data).filter((v) => v.kind === filter);
  const marks = new Set(data.done[today] ?? []);
  const done = todays.filter((v) => marks.has(v.id)).length;
  const rate = percentage(done, todays.length);
  return (
    <div className="sm-routine-layout">
      <section className="sm-card">
        <div className="sm-card-head">
          <h2>
            <span className="sm-heading-icon">▦</span> My Schedule
          </h2>
          <button
            className="sm-btn primary sm-routine-add"
            type="button"
            disabled={!s.canEdit}
            onClick={() => setEditor({ initial: null })}
          >
            <Icon name="plus" size={15} /> Schedule
          </button>
        </div>
        <div className="sm-routine-filter" aria-label="Schedule type">
          {([["today", "Today"], ...KINDS] as const).map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={"sm-btn" + (filter === key ? " primary" : "")}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="sm-routine-subhead">
          <strong>
            {filter === "today" ? (
              <DateText day={today} />
            ) : (
              KINDS.find(([key]) => key === filter)?.[1]
            )}
          </strong>
          <span>{rows.length} activities</span>
        </div>
        {rows.length === 0 && (
          <div className="sm-empty">
            <span className="sm-heading-icon">▦</span>
            <strong>No scheduled activities</strong>
            <span>Create a recurring schedule to get started.</span>
          </div>
        )}
        <div className="sm-routine-rows">
          {rows.map((v) => {
            const checked = filter === "today" && marks.has(v.id);
            const flexible = v.durationMinutes !== undefined;
            const elapsed =
              filter === "today" ? routineProgressMs(data, today, v) : 0;
            const showLog = filter === "today" && (flexible || elapsed > 0);
            return (
              <div
                className={
                  "sm-routine-row" +
                  (checked ? " is-done" : "") +
                  (showLog ? " sm-with-progress" : "")
                }
                key={v.id}
              >
                {filter === "today" && !flexible && (
                  <input
                    type="checkbox"
                    className="sm-routine-check"
                    disabled={!s.canEdit}
                    aria-label={
                      "Mark " +
                      v.title +
                      " as " +
                      (checked ? "not done" : "done")
                    }
                    checked={checked}
                    onChange={() => s.toggleRoutineDone(v.id, today)}
                  />
                )}
                <div
                  className={
                    "sm-routine-slot" +
                    (v.durationMinutes !== undefined ? " flexible" : "")
                  }
                >
                  <strong>{routineTimeLabel(v)}</strong>
                  {v.durationMinutes !== undefined && (
                    <span>Daily duration</span>
                  )}
                </div>
                <span
                  className={
                    "sm-routine-category " +
                    (v.durationMinutes !== undefined ? "duration" : v.category)
                  }
                  aria-hidden="true"
                >
                  {v.durationMinutes !== undefined ? (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                  ) : (
                    CATEGORY_MARKS[v.category]
                  )}
                </span>
                <div className="sm-routine-title">
                  <strong>{v.title}</strong>
                  <span>
                    {CATEGORIES.find(([key]) => key === v.category)?.[1]}
                    {filter === "specific"
                      ? " · " + v.days.map((d) => DAY_NAMES[d]).join(", ")
                      : filter === "today"
                        ? " · " +
                          (v.kind === "specific"
                            ? "Specific days"
                            : KINDS.find(([key]) => key === v.kind)?.[1])
                        : ""}
                  </span>
                  {v.note && <p>{v.note}</p>}
                </div>
                <div className="sm-actions compact">
                  {checked ? (
                    <span className="sm-routine-done-label">Done</span>
                  ) : filter === "today" && flexible && elapsed > 0 ? (
                    <span className="sm-routine-in-progress">In progress</span>
                  ) : null}
                  <button
                    type="button"
                    className="sm-icon-btn"
                    aria-label={"Edit " + v.title}
                    title="Edit schedule"
                    disabled={!s.canEdit}
                    onClick={() => setEditor({ initial: v })}
                  >
                    <Icon name="rename" size={15} />
                  </button>
                  <button
                    type="button"
                    className="sm-icon-btn danger"
                    aria-label={"Delete " + v.title}
                    title="Delete schedule"
                    disabled={!s.canEdit}
                    onClick={() => s.deleteRoutine(v.id)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
                {showLog && (
                  <RoutineLog
                    key={today + ":" + v.id}
                    data={data}
                    day={today}
                    item={v}
                  />
                )}
              </div>
            );
          })}
        </div>
        <p className="sm-footnote">
          {filter === "today"
            ? "Check off fixed-time activities. Daily duration goals complete automatically when enough time is logged."
            : "Recurring schedules repeat each week. Specific days are added to your weekday or weekend plan."}
        </p>
      </section>
      <aside className="sm-routine-side">
        {editor && (
          <section className="sm-card sm-routine-editor-card">
            <ScheduleEditor
              key={editor.initial?.id ?? "new"}
              initial={editor.initial}
              onClose={() => setEditor(null)}
            />
          </section>
        )}
        <section className="sm-card sm-routine-progress">
          <div className="sm-card-head">
            <h2>
              <span className="sm-heading-icon">◉</span> Today's Progress
            </h2>
          </div>
          <div className="sm-routine-progress-value">
            <strong>
              {done}
              <span> / {todays.length}</span>
            </strong>
            <span>{todays.length ? rate + "%" : "—"}</span>
          </div>
          <p className="sm-muted">Activities completed</p>
          <div
            className="sm-routine-progress-track"
            role="progressbar"
            aria-valuenow={rate}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Today's completion"
          >
            <span style={{ width: rate + "%" }} />
          </div>
          <div className="sm-routine-progress-counts">
            <div>
              <span className="sm-routine-dot done" /> Done{" "}
              <strong>{done}</strong>
            </div>
            <div>
              <span className="sm-routine-dot remaining" /> Remaining{" "}
              <strong>{todays.length - done}</strong>
            </div>
          </div>
          <button
            type="button"
            className="sm-btn sm-routine-track-link"
            onClick={onTracking}
          >
            View tracking <Icon name="right" size={15} />
          </button>
        </section>
      </aside>
    </div>
  );
}
export function TrackingPanel({ today }: { today: string }) {
  const s = useWorkspace();
  const data = s.selfManage.routine ?? EMPTY_ROUTINE;
  const [range, setRange] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const base = anchor ?? today;
  const start = range === "week" ? weekStart(base) : monthStart(base);
  const end = range === "week" ? dayOffset(start, 7) : monthStart(start, 1);
  const report = useMemo(
    () => routineReport(data, start, end, today),
    [data, start, end, today],
  );
  const { totals, days, activities } = report;
  const rate = percentage(totals.done, totals.planned);
  const earliest = data.versions.reduce(
    (day, v) => (v.from < day ? v.from : day),
    today,
  );
  const canPrev =
    start > (range === "week" ? weekStart(earliest) : monthStart(earliest));
  const canNext = end <= today;
  const move = (step: number) => {
    setAnchor(
      range === "week" ? dayOffset(start, step * 7) : monthStart(start, step),
    );
    setSelected(null);
  };
  const current =
    days.find((d) => d.date === selected) ??
    days.find((d) => d.date === today) ??
    days.at(-1);
  const max = Math.max(1, ...days.map((d) => d.planned));
  // Include future days as empty columns, never as missed activities.
  const columns = Array.from(
    { length: range === "week" ? 7 : Number(dayOffset(end, -1).slice(-2)) },
    (_, i) => dayOffset(start, i),
  );
  const judged = activities.filter((a) => a.done + a.missed > 0);
  const good = judged.filter(
    (a) => percentage(a.done, a.done + a.missed) >= 80,
  );
  const improve = judged
    .filter((a) => percentage(a.done, a.done + a.missed) < 80 && a.missed > 0)
    .sort(
      (a, b) =>
        percentage(a.done, a.done + a.missed) -
        percentage(b.done, b.done + b.missed),
    );
  return (
    <section className="sm-card sm-routine-tracking">
      <div className="sm-card-head">
        <h2>
          <span className="sm-heading-icon">▥</span> Routine Tracking
        </h2>
        <div className="sm-actions">
          {(["week", "month"] as const).map((r) => (
            <button
              type="button"
              key={r}
              aria-pressed={range === r}
              className={"sm-btn" + (range === r ? " primary" : "")}
              onClick={() => {
                setRange(r);
                setSelected(null);
              }}
            >
              {r === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
      </div>
      <div className="sm-routine-period">
        <div className="sm-actions">
          <button
            type="button"
            className="sm-btn"
            disabled={!canPrev}
            aria-label="Previous period"
            onClick={() => move(-1)}
          >
            <Icon name="left" size={16} />
          </button>
          <strong>
            {range === "week"
              ? dateLabel(start) + " – " + dateLabel(dayOffset(end, -1))
              : new Date(start + "T12:00:00").toLocaleDateString(undefined, {
                  month: "long",
                  year: "numeric",
                })}
          </strong>
          <button
            type="button"
            className="sm-btn"
            disabled={!canNext}
            aria-label="Next period"
            onClick={() => move(1)}
          >
            <Icon name="right" size={16} />
          </button>
        </div>
        <button
          type="button"
          className="sm-btn"
          onClick={() => {
            setAnchor(null);
            setSelected(null);
          }}
        >
          Current {range}
        </button>
      </div>
      <div className="sm-routine-metrics">
        {(
          [
            ["Completion rate", totals.planned ? rate + "%" : "—", "rate"],
            ["Planned", totals.planned, "planned"],
            ["Completed", totals.done, "done"],
            ["Missed", totals.missed, "missed"],
            ["Remaining today", totals.remaining, "remaining"],
          ] as const
        ).map(([label, value, tone]) => (
          <div className={"sm-routine-metric " + tone} key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="sm-routine-reports">
        <div className="sm-routine-report">
          <h3>Daily Completion</h3>
          <div className="sm-routine-legend">
            <span>
              <i className="sm-routine-dot done" /> Done
            </span>
            <span>
              <i className="sm-routine-dot missed" /> Missed
            </span>
            <span>
              <i className="sm-routine-dot remaining" /> Remaining
            </span>
          </div>
          <div
            className={"sm-routine-chart" + (range === "month" ? " month" : "")}
          >
            {columns.map((day, i) => {
              const d = days.find((v) => v.date === day);
              return (
                <button
                  key={day}
                  type="button"
                  className={
                    "sm-routine-column" +
                    (current?.date === day ? " selected" : "")
                  }
                  disabled={day > today}
                  aria-label={
                    dateLabel(day) +
                    ": " +
                    (d?.done ?? 0) +
                    " completed, " +
                    (d?.missed ?? 0) +
                    " missed, " +
                    (d?.remaining ?? 0) +
                    " remaining"
                  }
                  title={
                    day +
                    " · " +
                    (d?.done ?? 0) +
                    "/" +
                    (d?.planned ?? 0) +
                    " done"
                  }
                  onClick={() => setSelected(day)}
                >
                  <div className="sm-routine-chart-track">
                    {d &&
                      (["done", "missed", "remaining"] as const).map((kind) => (
                        <span
                          key={kind}
                          className={kind}
                          style={{ height: (d[kind] / max) * 100 + "%" }}
                        />
                      ))}
                  </div>
                  <span>
                    {range === "week"
                      ? DAY_NAMES[new Date(day + "T00:00:00Z").getUTCDay()]
                      : i === 0 || (i + 1) % 5 === 0 || i === columns.length - 1
                        ? i + 1
                        : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {totals.planned === 0 && (
            <p className="sm-muted">No scheduled activities in this period.</p>
          )}
          {current && (
            <div className="sm-routine-detail">
              <h3>
                <DateText day={current.date} />
              </h3>
              {!current.items.length ? (
                <p className="sm-muted">Nothing planned.</p>
              ) : (
                current.items.map(({ item, done }) => (
                  <div className="sm-routine-detail-row" key={item.id}>
                    <span>
                      <small>{routineTimeLabel(item)} · </small>
                      {item.title}
                      {(item.durationMinutes !== undefined ||
                        routineProgressMs(data, current.date, item) > 0) && (
                        <small className="sm-history-elapsed">
                          {routineElapsed(
                            routineProgressMs(data, current.date, item),
                          )}
                          {item.durationMinutes !== undefined
                            ? " / " +
                              routineElapsed(item.durationMinutes * 60000)
                            : " logged"}
                        </small>
                      )}
                    </span>
                    <span
                      className={
                        "sm-routine-status " +
                        (done
                          ? "done"
                          : current.date === today
                            ? "remaining"
                            : "missed")
                      }
                    >
                      {done
                        ? "Done"
                        : current.date === today
                          ? "Remaining"
                          : "Missed"}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
        <div className="sm-routine-report">
          <h3>Activity Consistency</h3>
          {!activities.length && (
            <p className="sm-muted">
              Your recurring activities will appear here.
            </p>
          )}
          {activities.map((a) => (
            <div className="sm-routine-consistency" key={a.id}>
              <div>
                <strong>{a.title}</strong>
                <small>
                  {a.done}/{a.total} · {percentage(a.done, a.total)}%
                </small>
              </div>
              <div className="sm-routine-progress-track">
                <span style={{ width: percentage(a.done, a.total) + "%" }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="sm-routine-insights">
        <div className="sm-routine-report">
          <h3 className="positive">
            <Icon name="check" size={16} /> Doing well
          </h3>
          {good.length ? (
            good.map((a) => (
              <p key={a.id}>
                <strong>{a.title}</strong>
                <span>{percentage(a.done, a.done + a.missed)}% completed</span>
              </p>
            ))
          ) : (
            <p className="sm-muted">No results yet.</p>
          )}
        </div>
        <div className="sm-routine-report">
          <h3 className="attention">
            <Icon name="warning" size={16} /> Needs improvement
          </h3>
          {improve.length ? (
            improve.map((a) => (
              <p key={a.id}>
                <strong>{a.title}</strong>
                <span>{a.missed} missed</span>
              </p>
            ))
          ) : (
            <p className="sm-muted">No activities below 80% completed.</p>
          )}
        </div>
      </div>
      <p className="sm-footnote">
        Future days are excluded. Unchecked activities today are remaining, not
        missed. Consistency insights exclude today's remaining activities;
        previous schedule versions are kept.
      </p>
    </section>
  );
}
