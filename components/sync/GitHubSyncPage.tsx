"use client";
import { useState } from "react";
import { useWorkspace } from "@/hooks/useWorkspace";
import { countNodes, allPages } from "@/lib/workspace/tree";
import { Icon } from "@/components/ui/Icon";
import PullRecoveryCard from "./PullRecoveryCard";
export default function GitHubSyncPage() {
  const s = useWorkspace(),
    [password, setPassword] = useState(""),
    [show, setShow] = useState(false);
  const stats = countNodes(s.notespaces.flatMap((n) => n.treeData));
  const pending = allPages(s.notespaces).filter((p) =>
    s.storage.drafts.has(p.key),
  ).length;
  const sync = async () => {
    if (!s.canEdit) return;
    await s.sync(password);
    setPassword("");
  };
  return (
    <div className="gh-sync-wrap" style={{ maxWidth: 560, margin: "0 auto" }}>
      <div className="gh-hero-card">
        <div className="gh-hero-top">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span className="gh-badge">
              <Icon name="github" size={13} stroke={2.4} />
              <span>GitHub Sync</span>
            </span>
            {s.lastSyncedAt ? (
              <span style={{ fontSize: 11, color: "#94a3b8" }}>
                Last synced:{" "}
                <strong style={{ color: "#e2e8f0" }}>{s.lastSyncedAt}</strong>
              </span>
            ) : (
              <span style={{ fontSize: 11, color: "#64748b" }}>
                Ready to push
              </span>
            )}
          </div>
          <button
            type="button"
            className="gh-back-btn"
            disabled={!s.canEdit}
            onClick={() => s.closeSync()}
          >
            <Icon name="left" size={13} stroke={2.4} />
            <span>Back</span>
          </button>
        </div>
        <div>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: "#ffffff",
              letterSpacing: "-0.02em",
              marginBottom: 4,
            }}
          >
            Push JSON to GitHub
          </h1>
          <p style={{ fontSize: 13, color: "#94a3b8" }}>
            Enter your password to push all Notespaces and Self Manage JSON to
            the repository.
          </p>
        </div>
        <div className="gh-stat-strip">
          <span className="gh-stat-chip">Scope: All Notespaces</span>
          <span className="gh-stat-chip">{stats.folders} Folders</span>
          <span className="gh-stat-chip">{stats.pages} Pages</span>
          <span className="gh-stat-chip">
            {s.selfManage.tasks.length} tasks
          </span>
          <span className="gh-stat-chip">
            {Object.keys(s.selfManage.dailyMs).length} study days
          </span>
          <span className="gh-stat-chip" style={{ color: "#6ee7b7" }}>
            {pending} pending pages
          </span>
        </div>
      </div>
      <PullRecoveryCard />
      <div className="gh-card" style={{ marginTop: 4 }}>
        <div className="gh-card-title">
          <Icon name="lock" size={16} color="#34d399" />
          <span>Enter Password to Sync</span>
        </div>
        <div className="gh-field">
          <label className="gh-label" htmlFor="gh-admin-password-input">
            <span>
              Admin Password <span style={{ color: "#f43f5e" }}>*Required</span>
            </span>
          </label>
          <div className="gh-pass-wrap">
            <input
              id="gh-admin-password-input"
              type={show ? "text" : "password"}
              className="gh-input mono"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void sync();
              }}
              placeholder="Enter password..."
              disabled={!s.canEdit}
              autoComplete="current-password"
            />
            <button
              type="button"
              className="gh-eye-btn"
              onClick={() => setShow((v) => !v)}
              title={show ? "Hide Password" : "Show Password"}
            >
              <Icon name={show ? "eyeOff" : "eye"} size={15} stroke={2.2} />
            </button>
          </div>
        </div>
        {(s.syncError || s.pullNotice) && (
          <div className="gh-error-box">
            <Icon
              name="error"
              size={16}
              stroke={2.4}
              style={{ flexShrink: 0 }}
            />
            <span>{s.syncError || s.pullNotice}</span>
          </div>
        )}
        <button
          type="button"
          className="gh-execute-btn"
          disabled={!s.canEdit}
          onClick={() => void sync()}
        >
          <Icon name="push" size={16} stroke={2.4} />
          <span>
            {s.syncing
              ? "Pushing JSON to GitHub..."
              : "Verify Password & Push to GitHub"}
          </span>
        </button>
        <div className="gh-log-box" style={{ marginTop: 4 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "#94a3b8",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Progress
          </div>
          {s.syncSteps.map((step) => (
            <div key={step.id} className={"gh-step-row " + step.status}>
              <Icon
                name={
                  step.status === "done"
                    ? "check"
                    : step.status === "fail"
                      ? "close"
                      : "circle"
                }
                size={14}
                stroke={
                  step.status === "done" || step.status === "fail" ? 2.6 : 2.4
                }
                color={
                  step.status === "done"
                    ? "#34d399"
                    : step.status === "fail"
                      ? "#f43f5e"
                      : "#64748b"
                }
                style={{ marginTop: 2 }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{step.label}</div>
                <div
                  style={{
                    fontSize: 11,
                    opacity: 0.85,
                    wordBreak: "break-word",
                  }}
                >
                  {step.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
