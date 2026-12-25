"use client";

import { useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import StyledDropdown from "@/components/ui/StyledDropdown";
import TaskDatePicker from "./TaskDatePicker";
import { id } from "@/lib/workspace/tree";
import { calendarDate } from "@/lib/workspace/task-calendar";
import type {
  GoalCategory,
  GoalHorizon,
  GoalTarget,
  LifeGoal,
  LifeGoalsData,
} from "@/types/workspace";

const EMPTY: LifeGoalsData = { goals: [] };
const horizons = [
  {
    value: "short",
    label: "Short-term",
    period: "Within 1 year",
    icon: "calendar",
  },
  { value: "mid", label: "Mid-term", period: "1–3 years", icon: "layers" },
  { value: "long", label: "Long-term", period: "3+ years", icon: "flag" },
] as const;
const horizonOptions = horizons.map(
  (h) => [h.value, h.label + " · " + h.period] as const,
);
const categories = [
  ["education", "Education"],
  ["career", "Career"],
  ["personal", "Personal"],
  ["health", "Health"],
  ["finance", "Finance"],
  ["family", "Family"],
  ["other", "Other"],
] as const;
const categoryOptions = [["all", "All categories"], ...categories] as const;
const targetOptions = [
  ["year", "Year"],
  ["month", "Month and year"],
  ["date", "Exact date"],
  ["none", "No target date"],
] as const;
const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const monthOptions = Array.from(
  { length: 12 },
  (_, i) =>
    [
      String(i + 1),
      new Date(2026, i, 1).toLocaleDateString("en", { month: "long" }),
    ] as const,
);
const labelOf = (c: GoalCategory) =>
  categories.find(([v]) => v === c)?.[1] ?? "Other";
const horizonLabel = (v: GoalHorizon) =>
  horizons.find((h) => h.value === v)?.label ?? v;
const targetLabel = (t: GoalTarget) =>
  t === null
    ? "No target date"
    : t.kind === "year"
      ? String(t.year)
      : t.kind === "month"
        ? monthNames[t.month - 1] + " " + t.year
        : new Date(t.date + "T00:00:00Z").toLocaleDateString("en", {
            month: "short",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          });

type Draft = {
  title: string;
  description: string;
  horizon: GoalHorizon;
  category: GoalCategory;
  targetKind: "year" | "month" | "date" | "none";
  year: number;
  month: number;
  date: string;
};
type Screen =
  | { kind: "list" }
  | { kind: "read"; id: string }
  | {
      kind: "edit";
      id?: string;
      backId?: string;
      draft: Draft;
      expected: LifeGoalsData | undefined;
    }
  | { kind: "delete"; id: string; expected: LifeGoalsData | undefined };

function GoalIcon({
  name,
  size = 21,
}: {
  name: "goal" | "calendar" | "layers" | "flag";
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "goal" ? (
        <>
          <circle cx="11" cy="13" r="9" />
          <circle cx="11" cy="13" r="5" />
          <path d="m11 13 9-9m-4 0h4v4" />
        </>
      ) : name === "calendar" ? (
        <>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M7 3v4m10-4v4M3 10h18" />
        </>
      ) : name === "layers" ? (
        <>
          <path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5" />
        </>
      ) : (
        <>
          <path d="m2 21 8-11 5 7 2-3 5 7H2Zm10-11V3m0 0h7l-2 3 2 2h-7" />
        </>
      )}
    </svg>
  );
}
function CategoryChip({ category }: { category: GoalCategory }) {
  return (
    <span className={"lg-category lg-tone-" + category}>
      {labelOf(category)}
    </span>
  );
}
function years(data: LifeGoalsData, now: number, selected: number) {
  const result = new Set<number>([selected, now]);
  for (let i = -10; i <= 70; i++)
    if (now + i >= 1900 && now + i <= 9999) result.add(now + i);
  for (const g of data.goals) {
    if (g.target)
      result.add(
        g.target.kind === "date"
          ? Number(g.target.date.slice(0, 4))
          : g.target.year,
      );
  }
  for (const y of [selected - 1, selected + 1])
    if (y >= 1900 && y <= 9999) result.add(y);
  return [...result]
    .sort((a, b) => a - b)
    .map((y) => [String(y), String(y)] as const);
}

export default function LifeGoalsPanel({ today }: { today: string }) {
  const s = useWorkspace();
  const current = s.selfManage.lifeGoals;
  const data = current ?? EMPTY;
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const canEdit = s.canEdit;
  const [category, setCategory] = useState<GoalCategory | "all">("all");
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  const [error, setError] = useState("");
  const go = (next: Screen) => {
    setError("");
    setScreen(next);
  };
  const close = () => go({ kind: "list" });
  function openGoal(
    horizon: GoalHorizon = "short",
    goal?: LifeGoal,
    fromRead = false,
  ) {
    if (!canEdit) return;
    const chosen = goal?.horizon ?? horizon;
    const year = Math.min(
      9999,
      currentYear + (chosen === "short" ? 1 : chosen === "mid" ? 2 : 5),
    );
    const target = goal?.target;
    go({
      kind: "edit",
      id: goal?.id,
      backId: fromRead ? goal?.id : undefined,
      expected: current,
      draft: {
        title: goal?.title ?? "",
        description: goal?.description ?? "",
        horizon: chosen,
        category:
          goal?.category ?? (category === "all" ? "personal" : category),
        targetKind: goal ? (target?.kind ?? "none") : "year",
        year: target
          ? target.kind === "date"
            ? Number(target.date.slice(0, 4))
            : target.year
          : year,
        month:
          target?.kind === "month"
            ? target.month
            : target?.kind === "date"
              ? Number(target.date.slice(5, 7))
              : currentMonth,
        date: target?.kind === "date" ? target.date : today,
      },
    });
  }
  function updateDraft(patch: Partial<Draft>) {
    setScreen((prev) =>
      prev.kind === "edit"
        ? { ...prev, draft: { ...prev.draft, ...patch } }
        : prev,
    );
  }
  function commit(
    next: LifeGoalsData,
    expected: LifeGoalsData | undefined,
    message: string,
  ) {
    if (current !== expected) {
      setError(
        "Life Goals changed after Pull or Import. Cancel and reopen to keep the newer data.",
      );
      return false;
    }
    if (!s.saveLifeGoals(next, expected)) {
      setError(
        "Could not save. Check the data limit or wait for Sync/Pull to finish.",
      );
      return false;
    }
    s.showToast(message);
    return true;
  }
  function saveGoal(e: FormEvent) {
    e.preventDefault();
    if (screen.kind !== "edit" || !canEdit) return;
    const d = screen.draft;
    const title = d.title.trim();
    if (!title) {
      setError("Enter a goal title.");
      return;
    }
    if (
      d.targetKind === "date" &&
      (!calendarDate(d.date) || d.date < "1900-01-01")
    ) {
      setError("Choose a valid target date.");
      return;
    }
    if (
      (d.targetKind === "year" || d.targetKind === "month") &&
      (!Number.isInteger(d.year) || d.year < 1900 || d.year > 9999)
    ) {
      setError("Choose a valid target year.");
      return;
    }
    const target: GoalTarget =
      d.targetKind === "none"
        ? null
        : d.targetKind === "date"
          ? { kind: "date", date: d.date }
          : d.targetKind === "month"
            ? { kind: "month", year: d.year, month: d.month }
            : { kind: "year", year: d.year };
    const goal: LifeGoal = {
      id: screen.id ?? id("goal"),
      title,
      description: d.description.trim(),
      horizon: d.horizon,
      category: d.category,
      target,
    };
    const goals = screen.id
      ? data.goals.map((g) => (g.id === screen.id ? goal : g))
      : [...data.goals, goal];
    if (commit({ goals }, screen.expected, "Life goal saved")) {
      // If a filter is active, keep the saved card visible after its category changes.
      if (category !== "all") setCategory(goal.category);
      go(screen.backId ? { kind: "read", id: goal.id } : { kind: "list" });
    }
  }
  function requestDelete(itemId: string) {
    if (canEdit) go({ kind: "delete", id: itemId, expected: current });
  }
  function confirmDelete() {
    if (screen.kind !== "delete" || !canEdit) return;
    if (
      commit(
        { goals: data.goals.filter((g) => g.id !== screen.id) },
        screen.expected,
        "Goal deleted",
      )
    )
      close();
  }
  const errorBlock = error && (
    <p className="imp-error" role="alert">
      {error}
    </p>
  );
  const back = (action = close) => (
    <button type="button" className="sm-btn" onClick={action}>
      <Icon name="left" size={15} /> Back to Life Goals
    </button>
  );
  const dropdownProps = {
    className: "imp-dropdown",
    menuClassName: "pt-modern-menu",
    disabled: !canEdit,
  };

  if (screen.kind === "edit") {
    const d = screen.draft;
    const cancel = () =>
      go(
        screen.backId ? { kind: "read", id: screen.backId } : { kind: "list" },
      );
    return (
      <section className="imp-workspace lg-workspace">
        <div className="imp-edit-wrap">
          {back(cancel)}
          <form className="imp-panel imp-editor" onSubmit={saveGoal}>
            <h2>{screen.id ? "Edit life goal" : "New life goal"}</h2>
            <div className="imp-field">
              <label htmlFor="lg-title">Goal title</label>
              <input
                id="lg-title"
                required
                autoFocus
                maxLength={160}
                value={d.title}
                disabled={!canEdit}
                placeholder="e.g. Build my own business"
                onChange={(e) => updateDraft({ title: e.target.value })}
              />
            </div>
            <div className="imp-field">
              <label htmlFor="lg-horizon">Goal period</label>
              <StyledDropdown
                {...dropdownProps}
                id="lg-horizon"
                label="Goal period"
                value={d.horizon}
                options={horizonOptions}
                onChange={(v) => updateDraft({ horizon: v as GoalHorizon })}
                leadingIcon={
                  <GoalIcon
                    name={horizons.find((h) => h.value === d.horizon)!.icon}
                    size={18}
                  />
                }
              />
            </div>
            <div className="imp-field">
              <label htmlFor="lg-category">Category</label>
              <StyledDropdown
                {...dropdownProps}
                id="lg-category"
                label="Category"
                value={d.category}
                options={categories}
                onChange={(v) => updateDraft({ category: v as GoalCategory })}
              />
            </div>
            <div className="imp-field">
              <label htmlFor="lg-target-type">Target date type</label>
              <StyledDropdown
                {...dropdownProps}
                id="lg-target-type"
                label="Target date type"
                value={d.targetKind}
                options={targetOptions}
                onChange={(v) =>
                  updateDraft({ targetKind: v as Draft["targetKind"] })
                }
                leadingIcon={<GoalIcon name="calendar" size={18} />}
              />
            </div>
            {d.targetKind === "date" ? (
              <div className="imp-custom-dates">
                <TaskDatePicker
                  label="Target date"
                  disabled={!canEdit}
                  value={d.date}
                  onChange={(date) => updateDraft({ date })}
                />
              </div>
            ) : (
              d.targetKind !== "none" && (
                <div className="imp-form-pair">
                  <div className="imp-field">
                    <label htmlFor="lg-year">Target year</label>
                    <StyledDropdown
                      {...dropdownProps}
                      id="lg-year"
                      label="Target year"
                      value={String(d.year)}
                      options={years(data, currentYear, d.year)}
                      onChange={(v) => updateDraft({ year: Number(v) })}
                    />
                  </div>
                  {d.targetKind === "month" && (
                    <div className="imp-field">
                      <label htmlFor="lg-month">Target month</label>
                      <StyledDropdown
                        {...dropdownProps}
                        id="lg-month"
                        label="Target month"
                        value={String(d.month)}
                        options={monthOptions}
                        onChange={(v) => updateDraft({ month: Number(v) })}
                      />
                    </div>
                  )}
                </div>
              )
            )}
            <div className="imp-field">
              <label htmlFor="lg-description">Description (optional)</label>
              <textarea
                id="lg-description"
                rows={5}
                maxLength={4000}
                value={d.description}
                disabled={!canEdit}
                onChange={(e) => updateDraft({ description: e.target.value })}
                placeholder="What do you want to achieve, and why?"
              />
            </div>
            {errorBlock}
            <div className="imp-form-actions">
              <button type="button" className="sm-btn" onClick={cancel}>
                Cancel
              </button>
              <button
                type="submit"
                className="sm-btn primary"
                disabled={!canEdit || !d.title.trim()}
              >
                <Icon name="check" size={15} /> Save goal
              </button>
            </div>
          </form>
        </div>
      </section>
    );
  }
  if (screen.kind === "delete") {
    const goal = data.goals.find((g) => g.id === screen.id);
    return (
      <section className="imp-workspace lg-workspace">
        <div className="imp-edit-wrap">
          <div className="imp-panel imp-editor">
            <h2>Delete life goal?</h2>
            <p className="imp-delete-preview">
              {goal?.title ?? "This goal no longer exists."}
            </p>
            <p className="imp-muted">
              This goal will be removed from the saved JSON on this device and
              from the next successful GitHub sync.
            </p>
            {errorBlock}
            <div className="imp-form-actions">
              <button
                type="button"
                className="sm-btn"
                onClick={() => go({ kind: "read", id: screen.id })}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sm-btn imp-danger"
                disabled={!canEdit || !goal}
                onClick={confirmDelete}
              >
                <Icon name="trash" size={15} /> Delete
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }
  if (screen.kind === "read") {
    const goal = data.goals.find((g) => g.id === screen.id);
    return (
      <section className="imp-workspace lg-workspace">
        <div className="imp-read-wrap">
          <div className="imp-read-toolbar">
            {back()}
            {goal && (
              <div className="imp-tools">
                <button
                  className="sm-btn"
                  type="button"
                  disabled={!canEdit}
                  onClick={() => requestDelete(goal.id)}
                >
                  <Icon name="trash" size={16} /> Delete
                </button>
                <button
                  type="button"
                  className="sm-btn primary"
                  disabled={!canEdit}
                  onClick={() => openGoal(goal.horizon, goal, true)}
                >
                  <Icon name="rename" size={16} /> Edit goal
                </button>
              </div>
            )}
          </div>
          <article className="imp-panel imp-reader">
            {goal ? (
              <>
                <div className="imp-reader-title">
                  <span className="lg-reader-icon">
                    <GoalIcon name="goal" size={23} />
                  </span>
                  <h2>{goal.title}</h2>
                </div>
                <div className="imp-reader-meta">
                  <CategoryChip category={goal.category} />
                  <span>{horizonLabel(goal.horizon)}</span>
                  <span className="lg-target">
                    <GoalIcon name="calendar" size={15} />
                    {targetLabel(goal.target)}
                  </span>
                </div>
                <div className="imp-reader-body">
                  <h3>
                    <Icon name="lesson" size={20} /> Description
                  </h3>
                  <p>{goal.description || "No description added."}</p>
                </div>
              </>
            ) : (
              <p className="imp-muted">
                This goal was removed or changed by a pull or import.
              </p>
            )}
          </article>
        </div>
      </section>
    );
  }
  const visible =
    category === "all"
      ? data.goals
      : data.goals.filter((g) => g.category === category);
  return (
    <section className="imp-workspace lg-workspace" aria-label="Life Goals">
      <header className="lg-header">
        <div className="lg-title">
          <span className="lg-title-icon">
            <GoalIcon name="goal" size={29} />
          </span>
          <div>
            <h2>Life Goals</h2>
            <p>My long-term life plans and what I want to achieve</p>
          </div>
        </div>
        <div className="lg-toolbar">
          <StyledDropdown
            className="imp-dropdown lg-filter"
            menuClassName="pt-modern-menu"
            label="Filter goals by category"
            options={categoryOptions}
            value={category}
            onChange={(v) => setCategory(v as GoalCategory | "all")}
          />
          <button
            className="sm-btn primary lg-add"
            type="button"
            disabled={!canEdit}
            onClick={() => openGoal()}
          >
            <Icon name="plus" size={18} /> Goal
          </button>
        </div>
      </header>
      <div className="lg-board">
        {horizons.map((h) => {
          const goals = visible.filter((g) => g.horizon === h.value);
          return (
            <section
              key={h.value}
              className={"lg-column lg-" + h.value}
              aria-label={h.label + " goals"}
            >
              <div className="lg-column-head">
                <div className="lg-horizon-icon">
                  <GoalIcon name={h.icon} size={27} />
                </div>
                <div>
                  <h3>{h.label}</h3>
                  <p>{h.period}</p>
                </div>
              </div>
              <div className="lg-card-list">
                {goals.map((g) => (
                  <article className="lg-card" key={g.id}>
                    <button
                      type="button"
                      className="lg-card-open"
                      aria-label={"Read " + g.title}
                      onClick={() => go({ kind: "read", id: g.id })}
                    >
                      <span className="lg-card-title-row">
                        <span className="lg-card-title">{g.title}</span>
                        <CategoryChip category={g.category} />
                      </span>
                      <span className="lg-target">
                        <GoalIcon name="calendar" size={15} />
                        {targetLabel(g.target)}
                      </span>
                      {g.description && (
                        <span className="lg-description">{g.description}</span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="imp-icon lg-edit"
                      disabled={!canEdit}
                      title="Edit goal"
                      aria-label={"Edit " + g.title}
                      onClick={() => openGoal(g.horizon, g)}
                    >
                      <Icon name="rename" size={15} />
                    </button>
                  </article>
                ))}
                {!goals.length && (
                  <div className="lg-empty">
                    {category === "all"
                      ? "No goals yet."
                      : "No goals in this category."}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="sm-btn lg-column-add"
                disabled={!canEdit}
                onClick={() => openGoal(h.value)}
              >
                <Icon name="plus" size={16} /> Goal
                <span className="lg-sr-only"> in {h.label}</span>
              </button>
            </section>
          );
        })}
      </div>
    </section>
  );
}
