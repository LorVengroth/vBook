"use client";
import { useState } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";
import type { PullRecovery } from "@/lib/workspace/recovery";

function ConfirmRecovery({
  recovery,
}: {
  recovery: Extract<PullRecovery, { phase: "ready" | "replacing" }>;
}) {
  const s = useWorkspace();
  const [confirmed, setConfirmed] = useState(false);
  const busy = recovery.phase === "replacing";
  return (
    <>
      <p className="gh-recovery-copy">
        Backup prepared for {recovery.notespaceCount} Notespaces and{" "}
        {recovery.pageCount} pages. Download and verify the file before
        replacing this device's local workspace.
      </p>
      {recovery.unavailable.length > 0 && (
        <div className="gh-recovery-warning" role="status">
          <Icon name="warning" size={16} />
          <div>
            <strong>
              {recovery.unavailable.length} previously published files
              unavailable.
            </strong>
            <p>
              Locally saved content is included. Old server files that cannot be
              fetched are marked in the backup. They may need an older GitHub
              version to recover.
            </p>
            <details>
              <summary>View unavailable files</summary>
              <ul>
                {recovery.unavailable.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      )}
      {!busy && (
        <a
          className="gh-recovery-button"
          href={recovery.url}
          download={recovery.filename}
          onClick={() => s.markRecoveryDownload()}
        >
          <Icon name="export" size={15} />
          Download Recovery JSON
        </a>
      )}
      <label className="gh-recovery-check">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={!recovery.downloaded || busy}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          I saved the backup file
          {recovery.unavailable.length
            ? " and reviewed the unavailable files"
            : ""}
          . I understand this replaces all local Notespaces, including unsynced
          edits.
        </span>
      </label>
      <div className="gh-recovery-actions">
        <button
          type="button"
          className="gh-back-btn"
          disabled={busy}
          onClick={() => s.cancelManualPull()}
        >
          Cancel
        </button>
        <button
          type="button"
          className="gh-recovery-confirm"
          disabled={busy || !recovery.downloaded || !confirmed}
          onClick={() => void s.confirmManualPull(confirmed)}
        >
          {busy ? "Replacing local data..." : "Confirm & Pull Latest"}
        </button>
      </div>
    </>
  );
}

export default function PullRecoveryCard() {
  const s = useWorkspace();
  const recovery = s.pullRecovery;
  return (
    <section className="gh-card gh-recovery-card">
      <div className="gh-card-title">
        <Icon name="import" size={16} color="#93c5fd" />
        <span>Pull Latest from GitHub</span>
      </div>
      {!recovery && (
        <>
          <p className="gh-recovery-copy">
            Resolve a sync conflict using the latest deployed GitHub JSON. A
            backup is required. Only this device's local data is replaced;
            GitHub is not changed.
          </p>
          {s.pullRecoveryError && (
            <div className="gh-error-box" role="alert">
              {s.pullRecoveryError}
            </div>
          )}
          <button
            type="button"
            className="gh-recovery-button"
            disabled={!s.canEdit}
            onClick={() => void s.prepareManualPull()}
          >
            <Icon name="import" size={15} />
            Pull Latest from GitHub
          </button>
        </>
      )}
      {recovery?.phase === "preparing" && (
        <>
          <p className="gh-recovery-copy" role="status">
            Preparing recovery backup. Keep vBook open…
          </p>
          <button
            type="button"
            className="gh-back-btn"
            onClick={() => s.cancelManualPull()}
          >
            Cancel
          </button>
        </>
      )}
      {recovery && recovery.phase !== "preparing" && (
        <ConfirmRecovery key={recovery.url} recovery={recovery} />
      )}
    </section>
  );
}
