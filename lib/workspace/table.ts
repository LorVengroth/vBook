/** Table Block data stays in the existing per-page JSON format. */
export const MAX_TABLE_ROWS = 200;
export const MAX_TABLE_COLUMNS = 30;
export type TableAxis = "row" | "column";

const cellText = (value: unknown) =>
  typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : "";

export function blankTable(): string[][] {
  return [
    ["", ""],
    ["", ""],
    ["", ""],
  ];
}
function checkSize(rows: number, columns: number) {
  if (rows > MAX_TABLE_ROWS || columns > MAX_TABLE_COLUMNS)
    throw Error(
      `A table supports up to ${MAX_TABLE_ROWS} rows and ${MAX_TABLE_COLUMNS} columns.`,
    );
}
export function normalizeTableRows(value: unknown): string[][] {
  if (!Array.isArray(value) || !value.length) return blankTable();
  checkSize(value.length, 1);
  let columns = 1;
  for (const row of value) {
    if (Array.isArray(row)) {
      checkSize(value.length, row.length);
      columns = Math.max(columns, row.length);
    }
  }
  // Never silently truncate a valid table during load, import, or recovery.
  return value.map((row) =>
    Array.from({ length: columns }, (_, c) =>
      cellText(Array.isArray(row) ? row[c] : c === 0 ? row : undefined),
    ),
  );
}
export function appendTableAxis(rows: string[][], axis: TableAxis) {
  const width = rows[0].length;
  checkSize(
    rows.length + Number(axis === "row"),
    width + Number(axis === "column"),
  );
  return axis === "row"
    ? [...rows, Array<string>(width).fill("")]
    : rows.map((row) => [...row, ""]);
}
export function removeTableAxis(
  rows: string[][],
  axis: TableAxis,
  index: number,
) {
  const size = axis === "row" ? rows.length : rows[0].length;
  if (!Number.isInteger(index) || index < 0 || index >= size || size <= 1)
    return rows;
  return axis === "row"
    ? rows.filter((_, r) => r !== index)
    : rows.map((row) => row.filter((_, c) => c !== index));
}

/** Paste a rectangular selection; grow the destination without changing unrelated cells. */
export function overlayTableCells(
  rows: string[][],
  matrix: string[][],
  row: number,
  column: number,
) {
  if (
    !Number.isInteger(row) ||
    !Number.isInteger(column) ||
    row < 0 ||
    column < 0 ||
    row >= rows.length ||
    column >= rows[0].length
  )
    throw Error("Select a table cell first.");
  const source = normalizeTableRows(matrix);
  const height = Math.max(rows.length, row + source.length);
  const width = Math.max(rows[0].length, column + source[0].length);
  checkSize(height, width);
  const result = Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => rows[r]?.[c] ?? ""),
  );
  let overwritten = 0;
  source.forEach((values, r) =>
    values.forEach((value, c) => {
      const previous = result[row + r][column + c];
      if (previous !== "" && previous !== value) overwritten++;
      result[row + r][column + c] = value;
    }),
  );
  return { rows: result, overwritten };
}

/** Spreadsheet clipboard TSV. Quoted fields can contain tabs, quotes, and line breaks. */
export function parseTableTSV(text: string): string[][] | null {
  if (!text.includes("\t")) return null;
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false;
  const finishField = () => {
    row.push(field);
    field = "";
    checkSize(rows.length + 1, row.length);
  };
  const finishRow = () => {
    finishField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && !field.length) quoted = true;
    else if (ch === "\t") finishField();
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      finishRow();
    } else field += ch;
  }
  if (quoted) throw Error("Clipboard has an incomplete quoted table cell.");
  if (field || row.length || !rows.length) finishRow();
  return rows.some((r) => r.length > 1) ? normalizeTableRows(rows) : null;
}

/** Recognize copied Markdown pipe tables, including escaped literal pipes. */
export function parseMarkdownTable(text: string): string[][] | null {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2 || !lines[0].includes("|")) return null;
  const split = (line: string) => {
    let value = line.trim();
    if (value.startsWith("|")) value = value.slice(1);
    if (value.endsWith("|") && !value.endsWith("\\|"))
      value = value.slice(0, -1);
    const cells: string[] = [];
    let cell = "";
    for (let i = 0; i < value.length; i++) {
      if (value[i] === "\\" && value[i + 1] === "|") {
        cell += "|";
        i++;
      } else if (value[i] === "|") {
        cells.push(cell.trim());
        cell = "";
      } else cell += value[i];
    }
    return [...cells, cell.trim()];
  };
  const header = split(lines[0]),
    separator = split(lines[1]);
  if (
    header.length !== separator.length ||
    !separator.every((cell) => /^:?-{3,}:?$/.test(cell)) ||
    !lines.slice(2).every((line) => line.includes("|"))
  )
    return null;
  return normalizeTableRows([header, ...lines.slice(2).map(split)]);
}

/** Copy real HTML tables as plain text. Never mount the clipboard HTML. */
export function readClipboardTable(
  html: string,
  text: string,
): string[][] | null {
  if (html && /<table\b/i.test(html)) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const table = template.content.querySelector("table");
    if (table?.rows.length) {
      checkSize(table.rows.length, 1);
      if (table.querySelector("table"))
        throw Error("Nested tables are not supported.");
      const rows = Array.from(table.rows, (row) =>
        Array.from(row.cells, (cell, column) => {
          checkSize(table.rows.length, column + 1);
          if (cell.colSpan !== 1 || cell.rowSpan !== 1)
            throw Error(
              "Merged table cells are not supported. Paste a regular grid.",
            );
          cell
            .querySelectorAll("script,style,template")
            .forEach((el) => el.remove());
          cell.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
          return cell.textContent ?? "";
        }),
      );
      return normalizeTableRows(rows);
    }
  }
  return parseMarkdownTable(text) ?? parseTableTSV(text);
}
