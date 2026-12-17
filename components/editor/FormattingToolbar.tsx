"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import InsertButtons from "./InsertButtons";
const swatches = [
  ["Slate", "#e2e8f0"],
  ["Indigo", "#818cf8"],
  ["Emerald", "#34d399"],
  ["Sky", "#38bdf8"],
  ["Amber", "#fbbf24"],
  ["Rose", "#f43f5e"],
] as const;
const sizes = [
  ["14px", "Small (14px)"],
  ["16px", "Normal (16px)"],
  ["20px", "Large (20px)"],
  ["26px", "Heading (26px)"],
];
export default function FormattingToolbar() {
  const s = useWorkspace(),
    p = s.activePage;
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
    >
      <div className="tool-pill">
        <Icon name="size" size={13} stroke={2.4} color="#818cf8" />
        <span>Size:</span>
        <select
          id="toolbar-font-size"
          className="tool-select"
          value={size}
          onChange={(e) => s.applyStyle("fontSize", e.target.value)}
        >
          {sizes.map(([val, label]) => (
            <option key={val} value={val} style={{ background: "#0f172a" }}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="tool-pill">
        <Icon name="palette" size={13} stroke={2.4} color="#818cf8" />
        {[
          swatches[0],
          swatches[1],
          swatches[2],
          swatches[4],
          swatches[5],
          swatches[3],
        ].map(([name, color]) => (
          <button
            key={name}
            type="button"
            className="swatch"
            style={{ background: color }}
            title={name}
            onClick={() => s.applyStyle("color", color)}
          />
        ))}
        <label className="custom-swatch-label" title="Custom Color">
          <input
            type="color"
            id="custom-color-picker"
            onChange={(e) => s.applyStyle("color", e.target.value)}
          />
        </label>
      </div>
      <div className="tool-pill" style={{ padding: "2px 4px", gap: 2 }}>
        <button
          type="button"
          className="fmt-cmd-btn"
          title="Bold"
          onMouseDown={(e) => {
            e.preventDefault();
            s.richCommand("bold");
          }}
        >
          <Icon name="bold" size={13} stroke={2.6} />
        </button>
        <button
          type="button"
          className="fmt-cmd-btn"
          title="Italic"
          onMouseDown={(e) => {
            e.preventDefault();
            s.richCommand("italic");
          }}
        >
          <Icon name="italic" size={13} stroke={2.5} />
        </button>
        <button
          type="button"
          className="fmt-cmd-btn"
          title="Bullet List"
          onMouseDown={(e) => {
            e.preventDefault();
            s.richCommand("insertUnorderedList");
          }}
        >
          <Icon name="list" size={13} stroke={2.4} />
        </button>
      </div>
      <div className="tool-divider" />
      <InsertButtons />
    </div>
  );
}
