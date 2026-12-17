"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
export default function BackButton() {
  const s = useWorkspace();
  return (
    <button
      type="button"
      className="content-back-btn"
      title="Go back"
      onClick={() => s.back()}
    >
      <Icon name="left" size={14} stroke={2.4} />
      <span>Back</span>
    </button>
  );
}
