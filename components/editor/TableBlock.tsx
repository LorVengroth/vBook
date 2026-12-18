"use client";
import { useRef, useState, type ClipboardEvent } from "react";
import type { TableBlock as TableData } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import {
  MAX_TABLE_ROWS,
  MAX_TABLE_COLUMNS,
  readClipboardTable,
} from "@/lib/workspace/table";
import BlockActions from "./BlockActions";

export default function TableBlock({
  block,
  index,
  total,
}: {
  block: TableData;
  index: number;
  total: number;
}) {
  const s = useWorkspace();
  const edit = s.mode === "edit";
  const title = block.title ?? "";
  const [selected, setSelected] = useState({ row: 0, column: 0 });
  const menu = useRef<HTMLDetailsElement>(null);
  const rowCount = block.rows.length;
  const columnCount = block.rows[0].length;
  const row = Math.min(selected.row, rowCount - 1);
  const column = Math.min(selected.column, columnCount - 1);
  const paste = (
    event: ClipboardEvent<HTMLTextAreaElement>,
    r: number,
    c: number,
  ) => {
    if (!s.canEdit) return;
    try {
      const matrix = readClipboardTable(
        event.clipboardData.getData("text/html"),
        event.clipboardData.getData("text/plain"),
      );
      if (!matrix) return; // ordinary text uses normal textarea paste
      event.preventDefault();
      event.stopPropagation();
      s.pasteTableCells(block.id, r, c, matrix);
    } catch (error) {
      event.preventDefault();
      event.stopPropagation();
      s.showToast(
        error instanceof Error ? error.message : "Invalid table clipboard.",
        "error",
      );
    }
  };
  const renderRow = (values: string[], r: number, header = false) => (
    <tr key={r}>
      {values.map((value, c) => {
        const Cell = header ? "th" : "td";
        return (
          <Cell key={c} scope={header ? "col" : undefined}>
            {edit ? (
              <div className="vbook-table-field">
                <span className="vbook-table-mirror" aria-hidden="true">
                  {value + "\n"}
                </span>
                <textarea
                  id={`table-cell-${block.id}-${r}-${c}`}
                  aria-label={`${header ? "Header" : "Row " + (r + 1)}, column ${c + 1}`}
                  placeholder={header ? "Column " + (c + 1) : ""}
                  rows={1}
                  value={value}
                  readOnly={!s.canEdit}
                  onFocus={() => {
                    setSelected({ row: r, column: c });
                    s.setActiveBlock(block.id);
                  }}
                  onChange={(e) =>
                    s.setTableCell(block.id, r, c, e.target.value)
                  }
                  onPaste={(e) => paste(e, r, c)}
                />
              </div>
            ) : (
              <div className="vbook-table-value">{value || "\u00a0"}</div>
            )}
          </Cell>
        );
      })}
    </tr>
  );
  return (
    <section
      className={"vbook-table-block" + (edit ? " vbook-table-edit" : "")}
      aria-label="Table block"
    >
      {(edit || title.trim()) && (
        <div className="vbook-table-top">
          <div className="vbook-table-label">
            <Icon name="grid" size={15} color="#818cf8" />
            {edit ? (
              <div className="vbook-table-title-field">
                <span aria-hidden="true" className="vbook-table-title-mirror">
                  {(title || "Table") + "\n"}
                </span>
                <textarea
                  className="vbook-table-title-input"
                  aria-label="Table title or question"
                  title="Type a question or table title"
                  placeholder="Table"
                  rows={1}
                  value={title}
                  readOnly={!s.canEdit || !!s.dialog}
                  onFocus={() => {
                    if (s.canEdit) s.setActiveBlock(block.id);
                  }}
                  onChange={(e) => {
                    if (s.canEdit && !s.dialog)
                      s.updateBlock(block.id, { title: e.target.value });
                  }}
                />
              </div>
            ) : (
              <div className="vbook-table-title-text">{title}</div>
            )}
          </div>
          {edit && (
            <div className="vbook-table-actions">
              <BlockActions id={block.id} index={index} total={total} inline />
            </div>
          )}
        </div>
      )}
      <div
        className="vbook-table-scroll"
        tabIndex={edit ? undefined : 0}
        aria-label="Table content"
      >
        <table
          className="vbook-table-grid"
          aria-label={title.trim() || "Table"}
          style={{ minWidth: Math.max(280, columnCount * 145) }}
        >
          {block.header && <thead>{renderRow(block.rows[0], 0, true)}</thead>}
          <tbody>
            {block.rows
              .slice(block.header ? 1 : 0)
              .map((values, r) =>
                renderRow(values, r + (block.header ? 1 : 0)),
              )}
          </tbody>
        </table>
      </div>
      {edit && (
        <div className="vbook-table-footer">
          <div className="vbook-table-grow">
            <button
              type="button"
              className="vbook-table-button"
              disabled={!s.canEdit || rowCount >= MAX_TABLE_ROWS}
              onClick={() => s.addTableAxis(block.id, "row")}
            >
              + Row
            </button>
            <button
              type="button"
              className="vbook-table-button"
              disabled={!s.canEdit || columnCount >= MAX_TABLE_COLUMNS}
              onClick={() => s.addTableAxis(block.id, "column")}
            >
              + Column
            </button>
          </div>
          <div className="vbook-table-options">
            <button
              type="button"
              className="vbook-table-header-toggle"
              role="switch"
              aria-checked={block.header}
              disabled={!s.canEdit}
              onClick={() => s.toggleTableHeader(block.id)}
            >
              Header row{" "}
              <span
                className={"vbook-table-switch" + (block.header ? " on" : "")}
                aria-hidden="true"
              />
            </button>
            <details
              className="vbook-table-menu"
              ref={menu}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  e.currentTarget.open = false;
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary
                className="vbook-table-button"
                aria-label="Table options"
                title="Table options"
              >
                •••
              </summary>
              <div className="vbook-table-popover">
                <div className="vbook-table-selection">
                  Row {row + 1} · Column {column + 1}
                </div>
                <button
                  type="button"
                  disabled={!s.canEdit || rowCount <= 1}
                  onClick={() => {
                    if (menu.current) menu.current.open = false;
                    s.requestRemoveTableAxis(block.id, "row", row);
                  }}
                >
                  Delete row {row + 1}
                </button>
                <button
                  type="button"
                  disabled={!s.canEdit || columnCount <= 1}
                  onClick={() => {
                    if (menu.current) menu.current.open = false;
                    s.requestRemoveTableAxis(block.id, "column", column);
                  }}
                >
                  Delete column {column + 1}
                </button>
              </div>
            </details>
          </div>
        </div>
      )}
    </section>
  );
}
