"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
export default function Toast() {
  const s = useWorkspace();
  return (
    <div
      id="toast"
      role="status"
      className={"toast-banner" + (s.toast ? " show" : "")}
    >
      <span
        id="toast-dot"
        style={{
          width: 8,
          height: 8,
          borderRadius: 9999,
          background: s.toast?.type === "error" ? "#f43f5e" : "#34d399",
          flexShrink: 0,
        }}
      />
      <span id="toast-text">{s.toast?.message || "Saved"}</span>
    </div>
  );
}
