// Pure JSON validation, shared by the browser and the GitHub publishing API.
function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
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
    !exact(value, ["version", "groups", "tasks", "dailyMs"]) ||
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
  return Object.entries(value.dailyMs).every(
    ([day, ms]) => isDate(day) && Number.isSafeInteger(ms) && ms > 0,
  );
}
module.exports = { isDate, isSelfManage };
