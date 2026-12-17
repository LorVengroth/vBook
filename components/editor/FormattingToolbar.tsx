"use client";
import { useEffect } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import InsertButtons from "./InsertButtons";
import StyledDropdown from "@/components/ui/StyledDropdown";
import type { ListStyle } from "@/lib/workspace/rich-text";

const swatches = [
  ["Slate", "#e2e8f0"],
  ["Indigo", "#818cf8"],
  ["Emerald", "#34d399"],
  ["Amber", "#fbbf24"],
  ["Rose", "#f43f5e"],
  ["Sky", "#38bdf8"],
] as const;
const highlights = [
  ["Yellow", "#854d0e"],
  ["Green", "#065f46"],
  ["Blue", "#1e40af"],
  ["Pink", "#9d174d"],
  ["Purple", "#5b21b6"],
] as const;
const sizes = [
  ["14px", "Small (14px)"],
  ["16px", "Normal (16px)"],
  ["20px", "Large (20px)"],
  ["26px", "Heading (26px)"],
] as const;
const lists: readonly (readonly [ListStyle, string])[] = [
  ["main", "◆ Main point"],
  ["toggle", "▸ Toggle main point"],
  ["disc", "• Bullet"],
  ["circle", "◦ Circle"],
  ["square", "▪ Square"],
  ["decimal", "1. Numbered"],
  ["lower-alpha", "a. Lowercase"],
  ["upper-alpha", "A. Uppercase"],
  ["lower-roman", "i. Roman"],
  ["upper-roman", "I. Roman"],
  ["indent", "Indent (Tab)"],
  ["outdent", "Outdent (Shift+Tab)"],
  ["none", "Remove list"],
];
export default function FormattingToolbar() {
  const s = useWorkspace(),
    p = s.activePage;
  useEffect(() => {
    const remember = () => s.rememberRichSelection();
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, [s]);
  const text = p?.blocks?.find(
    (b) => b.type === "text" && b.id === s.activeBlockId,
  );
  const size = text?.type === "text" ? text.fontSize : "16px";
  return (
    <div
      id="formatting-toolbar"
      className={
        "formatting-bar" +
        (s.view === "workspace" && p && s.mode === "edit" ? " open" : "")
      }
      onPointerDownCapture={() => s.rememberRichSelection()}
    >
      <div className="tool-pill">
        <Icon name="size" size={13} stroke={2.4} color="#818cf8" />
        <span>Size:</span>
        <StyledDropdown
          id="toolbar-font-size"
          className="tool-select"
          label="Text size"
          value={size || "16px"}
          options={sizes}
          disabled={!s.canEdit}
          onChange={(value) => s.applyStyle("fontSize", value)}
        />
      </div>
      <div className="tool-pill" role="group" aria-label="Text color">
        <Icon name="palette" size={13} stroke={2.4} color="#818cf8" />
        {swatches.map(([name, color]) => (
          <button
            key={name}
            type="button"
            className="swatch"
            style={{ background: color }}
            title={"Text color: " + name}
            aria-label={"Text color: " + name}
            disabled={!s.canEdit}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => s.applyStyle("color", color)}
          />
        ))}
        <label className="custom-swatch-label" title="Custom text color">
          <input
            type="color"
            id="custom-color-picker"
            aria-label="Custom text color"
            disabled={!s.canEdit}
            onChange={(e) => s.applyStyle("color", e.target.value)}
          />
        </label>
      </div>
      <div
        className="tool-pill highlight-pill"
        aria-label="Background highlight"
      >
        <span className="highlight-symbol" aria-hidden="true">
          H
        </span>
        {highlights.map(([name, color]) => (
          <button
            key={name}
            type="button"
            className="swatch highlight-swatch"
            style={{ background: color }}
            title={"Highlight: " + name}
            aria-label={"Highlight: " + name}
            disabled={!s.canEdit}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => s.highlightText(color)}
          />
        ))}
        <button
          type="button"
          className="fmt-cmd-btn clear-highlight"
          title="Remove highlight"
          aria-label="Remove highlight"
          disabled={!s.canEdit}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => s.highlightText("transparent")}
        >
          ×
        </button>
        <label
          className="custom-swatch-label highlight-custom"
          title="Custom highlight color"
        >
          <input
            type="color"
            id="custom-highlight-picker"
            aria-label="Custom highlight color"
            disabled={!s.canEdit}
            onChange={(e) => s.highlightText(e.target.value)}
          />
        </label>
      </div>
      <div className="tool-pill" style={{ padding: "2px 4px", gap: 2 }}>
        <button
          type="button"
          className="fmt-cmd-btn"
          title="Bold"
          aria-label="Bold"
          disabled={!s.canEdit}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => s.richCommand("bold")}
        >
          <Icon name="bold" size={13} stroke={2.6} />
        </button>
        <button
          type="button"
          className="fmt-cmd-btn"
          title="Italic"
          aria-label="Italic"
          disabled={!s.canEdit}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => s.richCommand("italic")}
        >
          <Icon name="italic" size={13} stroke={2.5} />
        </button>
        <StyledDropdown
          className="tool-select list-style-trigger"
          label="List style"
          value="List"
          options={lists}
          disabled={!s.canEdit}
          restoreFocusOnSelect={false}
          onChange={(value) => s.applyListStyle(value as ListStyle)}
        />
      </div>
      <div className="tool-divider" />
      <InsertButtons />
    </div>
  );
}
