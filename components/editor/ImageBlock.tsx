"use client";
import type { ImageBlock as ImageBlockData } from "@/types/workspace";
import { useWorkspace } from "@/hooks/useWorkspace";
import BlockActions from "./BlockActions";
export default function ImageBlock({
  block,
  index,
  total,
}: {
  block: ImageBlockData;
  index: number;
  total: number;
}) {
  const s = useWorkspace(),
    edit = s.mode === "edit",
    width = block.width || "100%",
    align = block.align || "center";
  const imageStyle = {
    minHeight: 160,
    objectFit: "contain" as const,
    width,
    maxWidth: "100%",
    height: "auto",
    display: "block",
    borderRadius: edit ? 8 : 12,
    margin:
      align === "left"
        ? "0 auto 0 0"
        : align === "right"
          ? "0 0 0 auto"
          : "0 auto",
    ...(!edit ? { border: "1px solid #1e293b" } : {}),
  };
  const input = (
    <input
      type="file"
      accept="image/*"
      style={{ display: "none" }}
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void s.insertImage(f, block.id);
        e.target.value = "";
      }}
    />
  );
  if (!block.src)
    return (
      <div className={"block-item" + (edit ? " editable-block" : "")}>
        <BlockActions id={block.id} index={index} total={total} />
        <label className="img-dropzone">
          <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>
            Click to upload image, drag &amp; drop, or press{" "}
            <span className="kbd-tag">Ctrl+V</span>
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
            Automatically compressed to max 1400px WebP
          </div>
          {edit && input}
        </label>
      </div>
    );
  const img = (
    <img
      loading="lazy"
      decoding="async"
      src={block.src}
      alt={block.caption || "Lesson image"}
      style={imageStyle}
    />
  );
  if (!edit)
    return (
      <figure style={{ margin: "12px 0" }}>
        {img}
        {block.caption && (
          <figcaption
            style={{
              textAlign: "center",
              marginTop: 8,
              color: block.captionColor,
              fontSize: block.captionSize,
            }}
          >
            {block.caption}
          </figcaption>
        )}
      </figure>
    );
  return (
    <div
      className={
        "block-item editable-block" +
        (s.activeBlockId === block.id ? " selected" : "")
      }
      onClick={() => s.setActiveBlock(block.id)}
    >
      <div className="img-card">
        <div className="img-toolbar">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span style={{ fontSize: 11, color: "#64748b" }}>Width:</span>
            {["40%", "70%", "100%"].map((w) => (
              <button
                key={w}
                type="button"
                className={"img-pill-btn" + (width === w ? " active" : "")}
                onClick={() => s.updateBlock(block.id, { width: w })}
              >
                {w === "40%" ? "Small" : w === "70%" ? "Medium" : "Full"}
              </button>
            ))}
            <span
              style={{
                width: 1,
                height: 14,
                background: "#1e293b",
                margin: "0 4px",
              }}
            />
            {(["left", "center", "right"] as const).map((a) => (
              <button
                key={a}
                type="button"
                className={"img-pill-btn" + (align === a ? " active" : "")}
                onClick={() => s.updateBlock(block.id, { align: a })}
              >
                {a[0].toUpperCase() + a.slice(1)}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <label className="img-pill-btn" style={{ cursor: "pointer" }}>
              <span>Replace</span>
              {input}
            </label>
            <BlockActions
              id={block.id}
              index={index}
              total={total}
              inline
              image
            />
          </div>
        </div>
        <div className="img-frame">{img}</div>
        <input
          type="text"
          className="img-caption-input"
          readOnly={!s.canEdit}
          value={block.caption}
          onChange={(e) => s.updateBlock(block.id, { caption: e.target.value })}
          placeholder="Optional caption..."
          style={{
            color: block.captionColor || "#94a3b8",
            fontSize: block.captionSize || "13px",
          }}
        />
      </div>
    </div>
  );
}
