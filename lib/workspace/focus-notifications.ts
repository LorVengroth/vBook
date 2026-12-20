import type { FocusSession } from "@/types/workspace";
import { formatStudy } from "./self-manage";

const PREF = "vbook-focus-desktop-alerts-v1";
const LAST = "vbook-last-focus-desktop-alert-v1";
export type DesktopAlertState = "unsupported" | "blocked" | "off" | "on";

function supported() {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof window.Notification === "function"
  );
}
function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function desktopAlertState(): DesktopAlertState {
  if (!supported()) return "unsupported";
  if (window.Notification.permission === "denied") return "blocked";
  return window.Notification.permission === "granted" && read(PREF) === "on"
    ? "on"
    : "off";
}

// Only call from an explicit user click, never on page load.
export async function enableDesktopAlerts(): Promise<DesktopAlertState> {
  if (!supported()) return "unsupported";
  try {
    const permission =
      window.Notification.permission === "default"
        ? await window.Notification.requestPermission()
        : window.Notification.permission;
    if (permission === "granted") write(PREF, "on");
  } catch {
    // The timer and JSON save continue to work even if notifications fail.
  }
  return desktopAlertState();
}
export function disableDesktopAlerts(): DesktopAlertState {
  write(PREF, "off");
  return desktopAlertState();
}
function show(title: string, body: string, tag: string) {
  if (desktopAlertState() !== "on") return false;
  try {
    const alert = new window.Notification(title, {
      body,
      tag,
      silent: true,
      icon: "/vbook-notification.png",
    });
    alert.onclick = () => {
      window.focus();
      alert.close();
    };
    return true; // Requested, not a guarantee the OS showed it.
  } catch {
    return false;
  }
}
export function testDesktopAlert() {
  return show(
    "vBook · Focus Timer",
    "Silent desktop alerts are enabled.",
    "vbook-focus-test",
  );
}
export function notifyFocusCompleted(session: FocusSession) {
  // The session's expected finish timestamp is stable after reload. Do not
  // notify twice if the same completed timer is recovered before local save.
  const expectedEnd =
    session.startedAt === null
      ? "paused"
      : String(session.startedAt + session.remainingMs);
  const key = expectedEnd + ":" + session.durationMs;
  if (desktopAlertState() !== "on" || read(LAST) === key) return;
  if (
    show(
      "vBook · Focus session complete",
      "You focused for " +
        formatStudy(session.durationMs) +
        ". Time for a short break.",
      "vbook-focus-complete",
    )
  )
    write(LAST, key);
}
