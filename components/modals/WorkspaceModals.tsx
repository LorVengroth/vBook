"use client";
import { useEffect, useRef } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { findNode } from "@/lib/workspace/tree";
import { Icon } from "@/components/ui/Icon";
export default function WorkspaceModals() {
  const s = useWorkspace(),
    d = s.dialog,
    ref = useRef<HTMLInputElement>(null),
    cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (d?.kind === "confirm") {
      const previous = document.activeElement;
      cancelRef.current?.focus();
      if (d.selfManageAction) {
        return () => {
          if (previous instanceof HTMLElement && previous.isConnected) {
            previous.focus({ preventScroll: true });
          } else {
            document
              .querySelector<HTMLButtonElement>(
                ".sm-routine-add, .sm-tasks .sm-card-head .sm-btn.primary",
              )
              ?.focus({ preventScroll: true });
          }
        };
      }
    }
    if (d?.kind === "node" || d?.kind === "notespace") {
      ref.current?.focus();
      if (
        (d.kind === "node" && d.renameId) ||
        (d.kind === "notespace" && d.action === "rename")
      )
        ref.current?.select();
    }
  }, [d?.kind]);
  if (!d) return null;
  if (d.kind === "confirm") {
    const complete = d.selfManageAction === "complete-task";
    const glass = !!d.selfManageAction;
    return (
      <div
        id="confirm-modal"
        className={
          "modal-backdrop open" + (glass ? " sm-confirm-backdrop" : "")
        }
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            s.closeDialog();
          } else if (e.key === "Tab") {
            e.preventDefault();
            const buttons = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button:not(:disabled)",
              ),
            );
            const index = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            buttons[
              (index + (e.shiftKey ? buttons.length - 1 : 1)) % buttons.length
            ]?.focus();
          }
        }}
      >
        <div
          className={"modal-card" + (glass ? " sm-confirm-card" : "")}
          style={{ maxWidth: glass ? 460 : 400 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-message"
        >
          <div className="modal-head">
            <div
              className={glass ? "sm-confirm-title" : undefined}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                color: complete ? "#6ee7b7" : "#fda4af",
              }}
            >
              {glass ? (
                <span
                  className={
                    "sm-confirm-icon" + (complete ? " success" : " danger")
                  }
                >
                  <Icon
                    name={complete ? "check" : "trash"}
                    size={22}
                    stroke={2}
                  />
                </span>
              ) : (
                <Icon name="warning" size={20} stroke={2.4} />
              )}
              <h3 id="confirm-title" className="modal-title">
                {d.title}
              </h3>
            </div>
          </div>
          <p id="confirm-message" className="modal-sub">
            {d.description}
          </p>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-cancel"
              ref={cancelRef}
              onClick={() => s.closeDialog()}
            >
              Cancel
            </button>
            <button
              type="button"
              id="confirm-action-btn"
              className={
                complete ? "sm-complete-confirm" : "btn-danger-confirm"
              }
              disabled={!s.canEdit}
              onClick={() => s.submitDialog()}
            >
              {complete
                ? "Complete task"
                : d.selfManageAction === "delete-routine"
                  ? "Delete schedule"
                  : glass
                    ? "Delete group"
                    : "Confirm"}
            </button>
          </div>
        </div>
      </div>
    );
  }
  const submitOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      s.submitDialog();
    } else if (e.key === "Escape") s.closeDialog();
  };
  if (d.kind === "node") {
    const rename = !!d.renameId,
      folder = d.nodeType === "folder",
      parent = findNode(s.tree, d.parentId);
    const title = rename
      ? "Rename " + (folder ? "Folder" : "Lesson Page")
      : d.parentId
        ? "Add Inside Folder"
        : "Create Root Folder or Page";
    const subtitle = rename
      ? "Update the display name in your tree."
      : d.parentId
        ? 'Creating inside "' + (parent?.title || "Folder") + '":'
        : "Choose whether to create a Folder or a Lesson Page:";
    return (
      <div id="node-modal" className="modal-backdrop open">
        <div
          className="modal-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <div className="modal-head">
            <h3 id="modal-title" className="modal-title">
              {title}
            </h3>
            <button
              type="button"
              className="icon-btn"
              title="Close"
              onClick={() => s.closeDialog()}
            >
              <Icon name="close" size={15} stroke={2.4} />
            </button>
          </div>
          <p id="modal-subtitle" className="modal-sub">
            {subtitle}
          </p>
          {!rename && (
            <div id="modal-type-selector" className="type-grid">
              <button
                type="button"
                id="select-type-folder"
                className={"type-choice" + (folder ? " active-folder" : "")}
                onClick={() => {
                  s.setNodeType("folder");
                  ref.current?.focus();
                }}
              >
                <Icon
                  name="folder"
                  size={16}
                  color="#fbbf24"
                  style={{ marginTop: 2 }}
                />
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>Folder</div>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>
                    Subject or sub-point container
                  </div>
                </div>
              </button>
              <button
                type="button"
                id="select-type-page"
                className={"type-choice" + (!folder ? " active-page" : "")}
                onClick={() => {
                  s.setNodeType("page");
                  ref.current?.focus();
                }}
              >
                <Icon
                  name="page"
                  size={16}
                  color="#38bdf8"
                  style={{ marginTop: 2 }}
                />
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>
                    Lesson Page
                  </div>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>
                    Notes, images &amp; VS Code blocks
                  </div>
                </div>
              </button>
            </div>
          )}
          <div>
            <label
              id="modal-input-label"
              className="modal-label"
              htmlFor="modal-node-input"
            >
              {rename ? "Name" : folder ? "Folder Name" : "Lesson Page Title"}
            </label>
            <input
              ref={ref}
              id="modal-node-input"
              type="text"
              className="modal-input"
              placeholder={
                rename
                  ? "Enter name..."
                  : folder
                    ? "e.g., Microservice Architecture"
                    : "e.g., Service Discovery with Eureka"
              }
              value={d.name}
              aria-invalid={!!s.nodeNameError}
              aria-describedby={s.nodeNameError ? "node-name-error" : undefined}
              onChange={(e) => s.setDialogName(e.target.value)}
              onKeyDown={submitOnEnter}
            />
            {s.nodeNameError && (
              <p id="node-name-error" className="name-error" role="alert">
                {s.nodeNameError}
              </p>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-cancel"
              onClick={() => s.closeDialog()}
            >
              Cancel
            </button>
            <button
              type="button"
              id="modal-submit-btn"
              className="btn-confirm"
              disabled={!d.name.trim() || !!s.nodeNameError}
              onClick={() => s.submitDialog()}
            >
              {rename ? "Save" : "Create"}
            </button>
          </div>
        </div>
      </div>
    );
  }
  const create = d.action === "create",
    rename = d.action === "rename";
  return (
    <div id="notespace-modal" className="modal-backdrop open">
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ns-modal-title"
      >
        <div className="modal-head">
          <h3 id="ns-modal-title" className="modal-title">
            {create
              ? "Create New Notespace"
              : rename
                ? "Rename Notespace"
                : "Import JSON into New Notespace"}
          </h3>
          <button
            type="button"
            className="icon-btn"
            title="Close"
            onClick={() => s.closeDialog()}
          >
            <Icon name="close" size={15} stroke={2.4} />
          </button>
        </div>
        <p id="ns-modal-desc" className="modal-sub">
          {create
            ? "Create a separate Notespace with its own folders, lesson pages, code blocks, and images."
            : rename
              ? "Update the name of your active Notespace."
              : "Existing Notespaces stay untouched. Choose a name for the new Notespace that will hold this imported data:"}
        </p>
        <div>
          <label
            id="ns-modal-label"
            className="modal-label"
            htmlFor="ns-modal-input"
          >
            {d.action === "import" ? "New Notespace Name" : "Notespace Name"}
          </label>
          <input
            ref={ref}
            id="ns-modal-input"
            type="text"
            className="modal-input"
            placeholder="e.g., Cloud & Microservices Notes"
            value={d.name}
            onChange={(e) => s.setDialogName(e.target.value)}
            onKeyDown={submitOnEnter}
          />
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn-cancel"
            onClick={() => s.closeDialog()}
          >
            Cancel
          </button>
          <button
            type="button"
            id="ns-modal-confirm"
            className="btn-confirm"
            onClick={() => s.submitDialog()}
          >
            {create
              ? "Create Notespace"
              : rename
                ? "Save Name"
                : "Import to New Notespace"}
          </button>
        </div>
      </div>
    </div>
  );
}
