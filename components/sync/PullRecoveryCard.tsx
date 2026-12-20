"use client";
import { useWorkspace } from "@/hooks/useWorkspace";
import { Icon } from "@/components/ui/Icon";

export default function PullRecoveryCard() {
  const s = useWorkspace();
  const recovery = s.pullRecovery;
  const busyText =
    recovery?.phase === "checking"
      ? "Checking GitHub..."
      : recovery?.phase === "preparing"
        ? "Protecting local notes..."
        : "Updating workspace...";
  return (
    <section className="gh-card gh-recovery-card">
      <div className="gh-card-title">
        <Icon name="import" size={16} color="#93c5fd" />
        <span>Pull Latest from GitHub</span>
      </div>
      <p className="gh-recovery-copy">
        Replace this device's workspace with the latest deployed GitHub data.
        Unsynced or unverified local notes and Self Manage data are backed up
        automatically in this browser.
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
        {recovery ? busyText : "Pull Latest from GitHub"}
      </button>
      {recovery && recovery.phase !== "replacing" && (
        <button
          type="button"
          className="gh-back-btn"
          onClick={() => s.cancelManualPull()}
        >
          Cancel
        </button>
      )}
      {s.localRecoveryBackups.length > 0 && (
        <details className="gh-recovery-copy">
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>
            Local recovery backups ({s.localRecoveryBackups.length})
          </summary>
          <p style={{ marginTop: 8 }}>
            Backups stay on this browser only. Restoring creates new Notespaces
            and does not replace current notes.
          </p>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              marginTop: 10,
            }}
          >
            {s.localRecoveryBackups.map((entry) => (
              <div key={entry.id} className="gh-log-box">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <strong style={{ color: "#e2e8f0" }}>
                    {new Date(entry.exportedAt).toLocaleString()}
                  </strong>
                  <span>{entry.notespaceCount} Notespaces</span>
                </div>
                {entry.unavailableCount > 0 && (
                  <span style={{ color: "#fde68a" }}>
                    {entry.unavailableCount} old published files unavailable;
                    marked in recovery.
                  </span>
                )}
                <div className="gh-recovery-actions">
                  <button
                    type="button"
                    className="gh-back-btn"
                    disabled={!s.canEdit}
                    onClick={() => void s.restoreLocalRecovery(entry.id)}
                  >
                    <Icon name="import" size={13} /> Restore
                  </button>
                  {entry.hasSelfManage && (
                    <button
                      type="button"
                      className="gh-back-btn"
                      disabled={!s.canEdit}
                      onClick={() => void s.restoreSelfManageRecovery(entry.id)}
                    >
                      Restore Self Manage
                    </button>
                  )}
                  <button
                    type="button"
                    className="gh-back-btn"
                    disabled={!s.canEdit}
                    onClick={() => s.requestDeleteLocalRecovery(entry.id)}
                  >
                    <Icon name="trash" size={13} /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
