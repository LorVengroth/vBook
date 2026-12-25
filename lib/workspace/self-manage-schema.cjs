// Pure JSON validation, shared by the browser and the GitHub publishing API.
function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
function isRoutineTiming(v) {
  if (v.durationMinutes !== undefined) {
    return (
      Number.isInteger(v.durationMinutes) &&
      v.durationMinutes >= 1 &&
      v.durationMinutes <= 1440 &&
      v.start === undefined &&
      v.end === undefined
    );
  }
  return (
    Number.isInteger(v.start) &&
    Number.isInteger(v.end) &&
    v.start >= 0 &&
    v.end <= 1440 &&
    v.start < v.end
  );
}
// Only a bounded AES-GCM envelope may enter the persisted workspace.
function isProblemTreeEnvelope(v) {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).sort().join(",") === "algorithm,ciphertext,iv,version" &&
    v.version === 1 &&
    v.algorithm === "AES-GCM" &&
    typeof v.iv === "string" &&
    /^[A-Za-z0-9+/]{16}$/.test(v.iv) &&
    typeof v.ciphertext === "string" &&
    v.ciphertext.length >= 24 &&
    v.ciphertext.length <= 1048576 &&
    v.ciphertext.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(v.ciphertext)
  );
}
// Improvement is optional for backward compatibility; plain text only.
function isImprovement(value) {
  const exact = (v, keys) =>
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
  const id = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(v);
  const text = (v, max, required = true) =>
    typeof v === "string" && v.length <= max && (!required || !!v.trim());
  const year = (y) => Number.isInteger(y) && y >= 1900 && y <= 9999;
  const period = (p) => {
    if (!p || typeof p !== "object") return false;
    if (p.kind === "year") return exact(p, ["kind", "year"]) && year(p.year);
    if (p.kind === "month")
      return (
        exact(p, ["kind", "year", "month"]) &&
        year(p.year) &&
        Number.isInteger(p.month) &&
        p.month >= 1 &&
        p.month <= 12
      );
    return (
      p.kind === "custom" &&
      exact(p, ["kind", "start", "end"]) &&
      isDate(p.start) &&
      isDate(p.end) &&
      p.start >= "1900-01-01" &&
      p.start <= p.end
    );
  };
  if (
    !exact(value, ["notes", "quotes"]) ||
    !Array.isArray(value.notes) ||
    !Array.isArray(value.quotes) ||
    value.notes.length > 1000 ||
    value.quotes.length > 1000
  )
    return false;
  const noteIds = new Set(),
    quoteIds = new Set();
  let size = 0;
  for (const n of value.notes) {
    if (
      !exact(n, ["id", "title", "description", "category", "period"]) ||
      !id(n.id) ||
      noteIds.has(n.id) ||
      !text(n.title, 160) ||
      !text(n.description, 4000, false) ||
      ![
        "personal",
        "learning",
        "career",
        "health",
        "finance",
        "family",
        "other",
      ].includes(n.category) ||
      !period(n.period)
    )
      return false;
    noteIds.add(n.id);
    size += n.title.length + n.description.length;
  }
  for (const q of value.quotes) {
    if (
      !exact(q, ["id", "text"]) ||
      !id(q.id) ||
      quoteIds.has(q.id) ||
      !text(q.text, 2000)
    )
      return false;
    quoteIds.add(q.id);
    size += q.text.length;
  }
  return size <= 400000;
}
// Optional, bounded plain-text Life Goals. Old workspaces remain valid.
function isLifeGoals(value) {
  const exact = (v, keys) =>
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
  const year = (v) => Number.isInteger(v) && v >= 1900 && v <= 9999;
  const validTarget = (v) => {
    if (v === null) return true;
    if (!v || typeof v !== "object") return false;
    if (v.kind === "year") return exact(v, ["kind", "year"]) && year(v.year);
    if (v.kind === "month")
      return (
        exact(v, ["kind", "year", "month"]) &&
        year(v.year) &&
        Number.isInteger(v.month) &&
        v.month >= 1 &&
        v.month <= 12
      );
    return (
      v.kind === "date" &&
      exact(v, ["kind", "date"]) &&
      isDate(v.date) &&
      v.date >= "1900-01-01"
    );
  };
  if (
    !exact(value, ["goals"]) ||
    !Array.isArray(value.goals) ||
    value.goals.length > 1000
  )
    return false;
  const ids = new Set();
  let textSize = 0;
  for (const g of value.goals) {
    if (
      !exact(g, [
        "id",
        "title",
        "description",
        "horizon",
        "category",
        "target",
      ]) ||
      typeof g.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(g.id) ||
      ids.has(g.id) ||
      typeof g.title !== "string" ||
      !g.title.trim() ||
      g.title.length > 160 ||
      typeof g.description !== "string" ||
      g.description.length > 4000 ||
      !["short", "mid", "long"].includes(g.horizon) ||
      ![
        "education",
        "career",
        "personal",
        "health",
        "finance",
        "family",
        "other",
      ].includes(g.category) ||
      !validTarget(g.target)
    )
      return false;
    ids.add(g.id);
    textSize += g.title.length + g.description.length;
  }
  return textSize <= 400000;
}
function isSelfManage(value) {
  const text = (s) =>
    typeof s === "string" && s.trim().length > 0 && s.length <= 300;
  const id = (s) => typeof s === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(s);
  const exact = (obj, fields) =>
    obj &&
    typeof obj === "object" &&
    !Array.isArray(obj) &&
    Object.keys(obj).every((k) => fields.includes(k));
  if (
    !exact(value, [
      "version",
      "groups",
      "tasks",
      "dailyMs",
      "routine",
      "problemTree",
      "improvement",
      "lifeGoals",
    ]) ||
    value.version !== 1 ||
    !Array.isArray(value.groups) ||
    !Array.isArray(value.tasks) ||
    value.groups.length > 5000 ||
    value.tasks.length > 20000 ||
    !value.dailyMs ||
    typeof value.dailyMs !== "object" ||
    Array.isArray(value.dailyMs) ||
    Object.keys(value.dailyMs).length > 40000
  )
    return false;
  if (
    value.problemTree !== undefined &&
    !isProblemTreeEnvelope(value.problemTree)
  )
    return false;
  if (value.improvement !== undefined && !isImprovement(value.improvement))
    return false;
  if (value.lifeGoals !== undefined && !isLifeGoals(value.lifeGoals))
    return false;
  const groups = new Set(),
    tasks = new Set();
  for (const g of value.groups) {
    if (
      !exact(g, ["id", "title", "deadline"]) ||
      !id(g.id) ||
      groups.has(g.id) ||
      !text(g.title) ||
      !isDate(g.deadline)
    )
      return false;
    groups.add(g.id);
  }
  for (const t of value.tasks) {
    if (
      !exact(t, ["id", "title", "deadline", "groupId"]) ||
      !id(t.id) ||
      tasks.has(t.id) ||
      !text(t.title)
    )
      return false;
    if (
      t.groupId === null
        ? !isDate(t.deadline)
        : !groups.has(t.groupId) || t.deadline !== null
    )
      return false;
    tasks.add(t.id);
  }
  if (value.routine !== undefined) {
    const r = value.routine;
    if (
      !exact(r, ["versions", "done", "progressMs"]) ||
      !Array.isArray(r.versions) ||
      r.versions.length > 5000 ||
      !r.done ||
      typeof r.done !== "object" ||
      Array.isArray(r.done) ||
      Object.keys(r.done).length > 40000
    )
      return false;
    const byId = new Map();
    for (const v of r.versions) {
      if (
        !exact(v, [
          "id",
          "title",
          "kind",
          "days",
          "start",
          "end",
          "durationMinutes",
          "category",
          "note",
          "from",
          "until",
        ]) ||
        !id(v.id) ||
        !text(v.title) ||
        !["weekdays", "weekend", "specific"].includes(v.kind) ||
        !Array.isArray(v.days) ||
        !v.days.length ||
        v.days.length > 7 ||
        !v.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) ||
        new Set(v.days).size !== v.days.length ||
        (v.kind === "weekdays" &&
          v.days.slice().sort().join() !== "1,2,3,4,5") ||
        (v.kind === "weekend" && v.days.slice().sort().join() !== "0,6") ||
        !isRoutineTiming(v) ||
        !["study", "project", "class", "personal", "break"].includes(
          v.category,
        ) ||
        typeof v.note !== "string" ||
        v.note.length > 500 ||
        !isDate(v.from) ||
        (v.until !== null && (!isDate(v.until) || v.until <= v.from))
      )
        return false;
      const list = byId.get(v.id) || [];
      list.push(v);
      byId.set(v.id, list);
    }
    for (const list of byId.values()) {
      list.sort((a, b) => a.from.localeCompare(b.from));
      for (let i = 1; i < list.length; i++)
        if (list[i - 1].until === null || list[i - 1].until > list[i].from)
          return false;
    }
    // Optional partial progress; old JSON with only done is still valid.
    if (r.progressMs !== undefined) {
      const progress = r.progressMs;
      if (
        !progress ||
        typeof progress !== "object" ||
        Array.isArray(progress) ||
        Object.keys(progress).length > 40000
      )
        return false;
      for (const [day, row] of Object.entries(progress)) {
        if (
          !isDate(day) ||
          !row ||
          typeof row !== "object" ||
          Array.isArray(row) ||
          !Object.keys(row).length ||
          Object.keys(row).length > 5000
        )
          return false;
        const weekday = new Date(day + "T00:00:00Z").getUTCDay();
        for (const [key, ms] of Object.entries(row)) {
          if (!id(key) || !Number.isSafeInteger(ms) || ms <= 0 || ms > 86400000)
            return false;
          const item = byId
            .get(key)
            ?.find(
              (v) =>
                v.from <= day &&
                (v.until === null || day < v.until) &&
                v.days.includes(weekday),
            );
          if (!item) return false;
          if (item.durationMinutes !== undefined) {
            const marks = r.done[day];
            if (marks !== undefined && !Array.isArray(marks)) return false;
            if (!!marks?.includes(key) !== ms >= item.durationMinutes * 60000)
              return false;
          }
        }
      }
    }
    for (const [day, ids] of Object.entries(r.done)) {
      if (
        !isDate(day) ||
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 5000 ||
        new Set(ids).size !== ids.length
      )
        return false;
      const weekday = new Date(day + "T00:00:00Z").getUTCDay();
      if (
        !ids.every(
          (key) =>
            id(key) &&
            byId
              .get(key)
              ?.some(
                (v) =>
                  v.from <= day &&
                  (v.until === null || day < v.until) &&
                  v.days.includes(weekday),
              ),
        )
      )
        return false;
    }
  }
  return Object.entries(value.dailyMs).every(
    ([day, ms]) => isDate(day) && Number.isSafeInteger(ms) && ms > 0,
  );
}
module.exports = { isDate, isSelfManage, isProblemTreeEnvelope };
