"use client";

import { useState, type FormEvent } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import StyledDropdown from "@/components/ui/StyledDropdown";
import TaskDatePicker from "./TaskDatePicker";
import { id } from "@/lib/workspace/tree";
import type {
  ImprovementCategory,
  ImprovementData,
  ImprovementNote,
  ImprovementPeriod,
  PersonalQuote,
} from "@/types/workspace";

const EMPTY: ImprovementData = { notes: [], quotes: [] };
const categories = [
  ["personal", "Personal"],
  ["learning", "Learning"],
  ["career", "Career"],
  ["health", "Health"],
  ["finance", "Finance"],
  ["family", "Family"],
  ["other", "Other"],
] as const;
const categoryIcons = {
  personal: "circle",
  learning: "lesson",
  career: "code",
  health: "check",
  finance: "grid",
  family: "brand",
  other: "folder",
} as const;
const periods = [
  ["year", "Year"],
  ["month", "Month"],
  ["custom", "Custom"],
] as const;
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleDateString("en", { month: "long" }),
);
const monthOptions = months.map((m, i) => [String(i + 1), m] as const);
const labelOf = (c: ImprovementCategory) =>
  categories.find(([value]) => value === c)?.[1] ?? "Other";
const periodLabel = (p: ImprovementPeriod) =>
  p.kind === "year"
    ? String(p.year)
    : p.kind === "month"
      ? months[p.month - 1] + " " + p.year
      : p.start + " → " + p.end;
const todayParts = (today: string) =>
  [Number(today.slice(0, 4)), Number(today.slice(5, 7))] as const;

type NoteDraft = {
  title: string;
  description: string;
  category: ImprovementCategory;
  kind: ImprovementPeriod["kind"];
  year: number;
  month: number;
  start: string;
  end: string;
};
type Screen =
  | { kind: "list" }
  | { kind: "read"; id: string }
  | {
      kind: "note";
      id?: string;
      draft: NoteDraft;
      expected: ImprovementData | undefined;
      backId?: string;
    }
  | {
      kind: "quote";
      id?: string;
      text: string;
      expected: ImprovementData | undefined;
    }
  | {
      kind: "delete";
      target: "note" | "quote";
      id: string;
      expected: ImprovementData | undefined;
    };
function yearOptions(data: ImprovementData, current: number, selected: number) {
  const years = new Set<number>([selected, current]);
  for (let i = -10; i <= 10; i++)
    if (current + i >= 1900 && current + i <= 9999) years.add(current + i);
  for (const n of data.notes)
    if (n.period.kind !== "custom") years.add(n.period.year);
  for (const i of [selected - 1, selected + 1])
    if (i >= 1900 && i <= 9999) years.add(i);
  return [...years]
    .sort((a, b) => b - a)
    .map((y) => [String(y), String(y)] as const);
}
function CategoryIcon({ category }: { category: ImprovementCategory }) {
  return (
    <span className={"imp-category-icon imp-tone-" + category}>
      <Icon name={categoryIcons[category]} size={19} />
    </span>
  );
}
function CategoryChip({ category }: { category: ImprovementCategory }) {
  return (
    <span className={"imp-category-chip imp-tone-" + category}>
      {labelOf(category)}
    </span>
  );
}

export default function ImprovementPanel({ today }: { today: string }) {
  const s = useWorkspace();
  const current = s.selfManage.improvement;
  const data = current ?? EMPTY;
  const [currentYear, currentMonth] = todayParts(today);
  const [kind, setKind] = useState<ImprovementPeriod["kind"]>("year");
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(currentMonth);
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  const [error, setError] = useState("");
  const canEdit = s.canEdit;
  const filtered = data.notes.filter((n) =>
    n.period.kind === "custom"
      ? kind === "custom"
      : n.period.kind === "year"
        ? kind === "year" && n.period.year === year
        : kind === "month" &&
          n.period.year === year &&
          n.period.month === month,
  );
  const go = (next: Screen) => {
    setError("");
    setScreen(next);
  };
  const close = () => go({ kind: "list" });
  function selectPeriod(p: ImprovementPeriod) {
    setKind(p.kind);
    if (p.kind !== "custom") setYear(p.year);
    if (p.kind === "month") setMonth(p.month);
  }
  function navigate(delta: number) {
    if (kind === "year")
      setYear((y) => Math.min(9999, Math.max(1900, y + delta)));
    if (kind === "month") {
      const total = year * 12 + month - 1 + delta;
      const nextYear = Math.floor(total / 12);
      if (nextYear >= 1900 && nextYear <= 9999) {
        setYear(nextYear);
        setMonth((total % 12) + 1);
      }
    }
  }
  function openNote(note?: ImprovementNote, fromRead = false) {
    if (!canEdit) return;
    const p = note?.period;
    go({
      kind: "note",
      id: note?.id,
      expected: current,
      backId: fromRead ? note?.id : undefined,
      draft: {
        title: note?.title ?? "",
        description: note?.description ?? "",
        category: note?.category ?? "personal",
        kind: p?.kind ?? kind,
        year: p && p.kind !== "custom" ? p.year : year,
        month: p?.kind === "month" ? p.month : month,
        start: p?.kind === "custom" ? p.start : today,
        end: p?.kind === "custom" ? p.end : today,
      },
    });
  }
  function openQuote(quote?: PersonalQuote) {
    if (canEdit)
      go({
        kind: "quote",
        id: quote?.id,
        text: quote?.text ?? "",
        expected: current,
      });
  }
  function requestDelete(target: "note" | "quote", itemId: string) {
    if (canEdit) go({ kind: "delete", target, id: itemId, expected: current });
  }
  function commit(
    next: ImprovementData,
    expected: ImprovementData | undefined,
    message: string,
  ) {
    if (current !== expected) {
      setError(
        "This data changed after Pull or Import. Cancel and reopen to avoid losing newer changes.",
      );
      return false;
    }
    if (!s.saveImprovement(next, expected)) {
      setError(
        "Could not save. Check the storage limit or wait for Sync/Pull to finish.",
      );
      return false;
    }
    s.showToast(message);
    return true;
  }
  function saveNote(e: FormEvent) {
    e.preventDefault();
    if (screen.kind !== "note" || !canEdit) return;
    const d = screen.draft;
    const title = d.title.trim();
    if (!title) {
      setError("Enter an improvement title.");
      return;
    }
    if (d.kind === "custom" && (!d.start || !d.end || d.start > d.end)) {
      setError("Choose a valid start and end date.");
      return;
    }
    const period: ImprovementPeriod =
      d.kind === "custom"
        ? { kind: "custom", start: d.start, end: d.end }
        : d.kind === "month"
          ? { kind: "month", year: d.year, month: d.month }
          : { kind: "year", year: d.year };
    const note: ImprovementNote = {
      id: screen.id ?? id("imp"),
      title,
      description: d.description.trim(),
      category: d.category,
      period,
    };
    const notes = screen.id
      ? data.notes.map((n) => (n.id === screen.id ? note : n))
      : [...data.notes, note];
    if (commit({ ...data, notes }, screen.expected, "Improvement saved")) {
      selectPeriod(period);
      go(screen.backId ? { kind: "read", id: note.id } : { kind: "list" });
    }
  }
  function saveQuote(e: FormEvent) {
    e.preventDefault();
    if (screen.kind !== "quote" || !canEdit) return;
    const value = screen.text.trim();
    if (!value) {
      setError("Write your quote first.");
      return;
    }
    const quote: PersonalQuote = { id: screen.id ?? id("quote"), text: value };
    const quotes = screen.id
      ? data.quotes.map((q) => (q.id === screen.id ? quote : q))
      : [...data.quotes, quote];
    if (commit({ ...data, quotes }, screen.expected, "Quote saved")) close();
  }
  function confirmDelete() {
    if (screen.kind !== "delete" || !canEdit) return;
    const next =
      screen.target === "note"
        ? { ...data, notes: data.notes.filter((n) => n.id !== screen.id) }
        : { ...data, quotes: data.quotes.filter((q) => q.id !== screen.id) };
    if (commit(next, screen.expected, "Deleted")) close();
  }
  const errorBlock = error && (
    <p className="imp-error" role="alert">
      {error}
    </p>
  );
  const back = (onClick = close, text = "Back to Improvement") => (
    <button className="sm-btn" type="button" onClick={onClick}>
      <Icon name="left" size={15} />
      {text}
    </button>
  );
  const dropdownProps = {
    className: "imp-dropdown",
    menuClassName: "pt-modern-menu",
    disabled: !canEdit,
  };
  const cancelNote = () =>
    go(
      screen.kind === "note" && screen.backId
        ? { kind: "read", id: screen.backId }
        : { kind: "list" },
    );
  if (screen.kind === "note") {
    const draft = screen.draft;
    const update = (patch: Partial<NoteDraft>) =>
      setScreen((prev) =>
        prev.kind === "note"
          ? { ...prev, draft: { ...prev.draft, ...patch } }
          : prev,
      );
    return (
      <section className="imp-workspace">
        <div className="imp-edit-wrap">
          {back(cancelNote)}
          <form className="imp-panel imp-editor" onSubmit={saveNote}>
            <h2>{screen.id ? "Edit improvement" : "New improvement"}</h2>
            <div className="imp-field">
              <label htmlFor="imp-title">What do you want to improve?</label>
              <input
                id="imp-title"
                autoFocus
                required
                maxLength={160}
                value={draft.title}
                disabled={!canEdit}
                onChange={(e) => update({ title: e.target.value })}
                placeholder="e.g. Improve my English"
              />
            </div>
            <div className="imp-field">
              <label htmlFor="imp-category">Category</label>
              <StyledDropdown
                {...dropdownProps}
                id="imp-category"
                label="Category"
                value={draft.category}
                options={categories}
                leadingIcon={
                  <Icon name={categoryIcons[draft.category]} size={18} />
                }
                onChange={(v) => update({ category: v as ImprovementCategory })}
              />
            </div>
            <div className="imp-field">
              <span>Period</span>
              <div
                className="imp-segments"
                role="group"
                aria-label="Improvement period"
              >
                {periods.map(([v, label]) => (
                  <button
                    type="button"
                    key={v}
                    aria-pressed={draft.kind === v}
                    disabled={!canEdit}
                    onClick={() => update({ kind: v })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {draft.kind === "custom" ? (
              <div className="imp-form-pair imp-custom-dates">
                <TaskDatePicker
                  label="Start date"
                  value={draft.start}
                  disabled={!canEdit}
                  onChange={(start) => update({ start })}
                />
                <TaskDatePicker
                  label="End date"
                  value={draft.end}
                  disabled={!canEdit}
                  onChange={(end) => update({ end })}
                />
              </div>
            ) : (
              <div className="imp-form-pair">
                <div className="imp-field">
                  <label htmlFor="imp-year">Year</label>
                  <StyledDropdown
                    {...dropdownProps}
                    id="imp-year"
                    label="Year"
                    value={String(draft.year)}
                    options={yearOptions(data, currentYear, draft.year)}
                    onChange={(v) => update({ year: Number(v) })}
                  />
                </div>
                {draft.kind === "month" && (
                  <div className="imp-field">
                    <label htmlFor="imp-month">Month</label>
                    <StyledDropdown
                      {...dropdownProps}
                      id="imp-month"
                      label="Month"
                      value={String(draft.month)}
                      options={monthOptions}
                      onChange={(v) => update({ month: Number(v) })}
                    />
                  </div>
                )}
              </div>
            )}
            <div className="imp-field">
              <label htmlFor="imp-description">Notes (optional)</label>
              <textarea
                id="imp-description"
                rows={7}
                maxLength={4000}
                value={draft.description}
                disabled={!canEdit}
                onChange={(e) => update({ description: e.target.value })}
                placeholder="Write what you want to improve and why..."
              />
            </div>
            {errorBlock}
            <div className="imp-form-actions">
              <button type="button" className="sm-btn" onClick={cancelNote}>
                Cancel
              </button>
              <button
                type="submit"
                className="sm-btn primary"
                disabled={!canEdit || !draft.title.trim()}
              >
                <Icon name="check" size={16} /> Save improvement
              </button>
            </div>
          </form>
        </div>
      </section>
    );
  }
  if (screen.kind === "quote")
    return (
      <section className="imp-workspace">
        <div className="imp-edit-wrap">
          {back()}
          <form className="imp-panel imp-editor" onSubmit={saveQuote}>
            <h2>{screen.id ? "Edit quote" : "New quote"}</h2>
            <div className="imp-field">
              <label htmlFor="imp-quote">A reminder to yourself</label>
              <textarea
                id="imp-quote"
                rows={6}
                autoFocus
                required
                maxLength={2000}
                disabled={!canEdit}
                placeholder="e.g. Small steps every day create a better future."
                value={screen.text}
                onChange={(e) => {
                  const text = e.target.value;
                  setScreen((prev) =>
                    prev.kind === "quote" ? { ...prev, text } : prev,
                  );
                }}
              />
            </div>
            {errorBlock}
            <div className="imp-form-actions">
              <button type="button" className="sm-btn" onClick={close}>
                Cancel
              </button>
              <button
                type="submit"
                className="sm-btn primary"
                disabled={!canEdit || !screen.text.trim()}
              >
                <Icon name="check" size={16} /> Save quote
              </button>
            </div>
          </form>
        </div>
      </section>
    );
  if (screen.kind === "delete") {
    const entry =
      screen.target === "note"
        ? data.notes.find((n) => n.id === screen.id)?.title
        : data.quotes.find((q) => q.id === screen.id)?.text;
    return (
      <section className="imp-workspace">
        <div className="imp-edit-wrap">
          <div className="imp-panel imp-editor">
            <h2>
              Delete {screen.target === "note" ? "improvement" : "quote"}?
            </h2>
            <p className="imp-delete-preview">
              {entry ?? "This item no longer exists."}
            </p>
            <p className="imp-muted">
              This item will be removed from your saved JSON on this device and
              from the next successful GitHub sync.
            </p>
            {errorBlock}
            <div className="imp-form-actions">
              <button
                className="sm-btn"
                type="button"
                onClick={() =>
                  go(
                    screen.target === "note"
                      ? { kind: "read", id: screen.id }
                      : { kind: "list" },
                  )
                }
              >
                Cancel
              </button>
              <button
                className="sm-btn imp-danger"
                type="button"
                disabled={!canEdit || entry === undefined}
                onClick={confirmDelete}
              >
                <Icon name="trash" size={16} /> Delete
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }
  if (screen.kind === "read") {
    const note = data.notes.find((n) => n.id === screen.id);
    return (
      <section className="imp-workspace">
        <div className="imp-read-wrap">
          <div className="imp-read-toolbar">
            {back()}
            {note && (
              <div className="imp-tools">
                <button
                  className="sm-btn"
                  type="button"
                  disabled={!canEdit}
                  onClick={() => requestDelete("note", note.id)}
                >
                  <Icon name="trash" size={16} /> Delete
                </button>
                <button
                  className="sm-btn primary"
                  type="button"
                  disabled={!canEdit}
                  onClick={() => openNote(note, true)}
                >
                  <Icon name="rename" size={16} /> Edit improvement
                </button>
              </div>
            )}
          </div>
          <article className="imp-panel imp-reader">
            {note ? (
              <>
                <div className="imp-reader-title">
                  <CategoryIcon category={note.category} />
                  <h2>{note.title}</h2>
                </div>
                <div className="imp-reader-meta">
                  <CategoryChip category={note.category} />
                  <span>{periodLabel(note.period)}</span>
                </div>
                <div className="imp-reader-body">
                  <h3>
                    <Icon name="lesson" size={19} /> Notes
                  </h3>
                  <p>{note.description || "No notes added."}</p>
                </div>
              </>
            ) : (
              <p className="imp-muted">
                This improvement was removed or changed by a pull or import.
              </p>
            )}
          </article>
        </div>
      </section>
    );
  }
  const atStart = year === 1900 && (kind === "year" || month === 1);
  const atEnd = year === 9999 && (kind === "year" || month === 12);
  return (
    <section className="imp-workspace" aria-label="Improvement and My Quotes">
      <header className="imp-page-head">
        <div className="imp-heading">
          <span className="imp-heading-icon" aria-hidden="true">
            ↗
          </span>
          <h2>Improvement</h2>
        </div>
        <div className="imp-toolbar">
          <div
            className="imp-segments"
            role="group"
            aria-label="Filter improvement period"
          >
            {periods.map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={kind === v}
                onClick={() => setKind(v)}
              >
                {label}
              </button>
            ))}
          </div>
          {kind !== "custom" && (
            <div className="imp-period-controls">
              <button
                className="imp-icon"
                type="button"
                disabled={atStart}
                aria-label="Previous period"
                onClick={() => navigate(-1)}
              >
                <Icon name="left" size={17} />
              </button>
              {kind === "month" && (
                <StyledDropdown
                  className="imp-dropdown imp-filter-month"
                  menuClassName="pt-modern-menu"
                  label="Month"
                  options={monthOptions}
                  value={String(month)}
                  onChange={(v) => setMonth(Number(v))}
                />
              )}
              <StyledDropdown
                className="imp-dropdown imp-filter-year"
                menuClassName="pt-modern-menu"
                label="Year"
                options={yearOptions(data, currentYear, year)}
                value={String(year)}
                onChange={(v) => setYear(Number(v))}
              />
              <button
                className="imp-icon"
                type="button"
                disabled={atEnd}
                aria-label="Next period"
                onClick={() => navigate(1)}
              >
                <Icon name="right" size={17} />
              </button>
            </div>
          )}
          <button
            className="sm-btn primary imp-add"
            type="button"
            disabled={!canEdit}
            onClick={() => openNote()}
          >
            <Icon name="plus" size={17} /> Improvement
          </button>
        </div>
      </header>
      <div className="imp-grid">
        <section className="imp-panel imp-notes">
          <div className="imp-panel-head">
            <h3>
              <Icon name="lesson" size={20} /> What I want to improve{" "}
              <span className="imp-count">{filtered.length}</span>
            </h3>
            <span className="imp-muted">
              {kind === "custom"
                ? "Custom dates"
                : kind === "month"
                  ? months[month - 1] + " " + year
                  : year}
            </span>
          </div>
          {filtered.length ? (
            <div className="imp-note-list">
              {filtered.map((note) => (
                <article className="imp-note" key={note.id}>
                  <button
                    className="imp-note-open"
                    type="button"
                    onClick={() => go({ kind: "read", id: note.id })}
                    aria-label={"Read " + note.title}
                  >
                    <CategoryIcon category={note.category} />
                    <span className="imp-note-content">
                      <span className="imp-note-title">{note.title}</span>
                      {note.description && (
                        <span className="imp-note-description">
                          {note.description}
                        </span>
                      )}
                      <span className="imp-note-meta">
                        <CategoryChip category={note.category} />
                        {note.period.kind === "custom" && (
                          <span>{periodLabel(note.period)}</span>
                        )}
                      </span>
                    </span>
                    <Icon name="right" size={16} className="imp-note-arrow" />
                  </button>
                  <button
                    className="imp-icon imp-edit"
                    type="button"
                    disabled={!canEdit}
                    title="Edit improvement"
                    aria-label={"Edit " + note.title}
                    onClick={() => openNote(note)}
                  >
                    <Icon name="rename" size={16} />
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div className="imp-empty">
              <Icon name="lesson" size={26} />
              <strong>No improvements for this period yet.</strong>
              <button
                className="sm-btn"
                type="button"
                disabled={!canEdit}
                onClick={() => openNote()}
              >
                <Icon name="plus" size={15} /> Add improvement
              </button>
            </div>
          )}
        </section>
        <section className="imp-panel imp-quotes">
          <div className="imp-panel-head">
            <h3>
              <span className="imp-quote-symbol" aria-hidden="true">
                “
              </span>{" "}
              My Quotes
            </h3>
            <button
              className="sm-btn"
              type="button"
              disabled={!canEdit}
              onClick={() => openQuote()}
            >
              <Icon name="plus" size={16} /> Quote
            </button>
          </div>
          {data.quotes.length ? (
            <div className="imp-quotes-list">
              {data.quotes.map((quote) => (
                <article className="imp-quote" key={quote.id}>
                  <span className="imp-quote-mark" aria-hidden="true">
                    “
                  </span>
                  <blockquote>{quote.text}</blockquote>
                  <div className="imp-quote-actions">
                    <button
                      className="imp-icon"
                      type="button"
                      disabled={!canEdit}
                      title="Edit quote"
                      aria-label="Edit quote"
                      onClick={() => openQuote(quote)}
                    >
                      <Icon name="rename" size={15} />
                    </button>
                    <button
                      className="imp-icon danger"
                      type="button"
                      disabled={!canEdit}
                      title="Delete quote"
                      aria-label="Delete quote"
                      onClick={() => requestDelete("quote", quote.id)}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="imp-empty">
              <span className="imp-quote-symbol" aria-hidden="true">
                “
              </span>
              <strong>No quotes yet.</strong>
              <p>Write a reminder to yourself.</p>
              <button
                className="sm-btn"
                type="button"
                disabled={!canEdit}
                onClick={() => openQuote()}
              >
                <Icon name="plus" size={15} /> Add quote
              </button>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
