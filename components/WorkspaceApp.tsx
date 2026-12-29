"use client";
import { useEffect, useState } from "react";
import { watchFocusDeadline } from "@/lib/workspace/self-manage";
import { WorkspaceController } from "@/lib/workspace/controller";
import { WorkspaceProvider, useWorkspace } from "@/hooks/useWorkspace";
import Sidebar from "./sidebar/Sidebar";
import Topbar from "./workspace/Topbar";
import FormattingToolbar from "./editor/FormattingToolbar";
import WorkspaceCanvas from "./workspace/WorkspaceCanvas";
import WorkspaceModals from "./modals/WorkspaceModals";
import Toast from "./ui/Toast";
function Shell() {
  const s = useWorkspace();
  const [paperTheme, setPaperTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    try {
      if (localStorage.getItem("vbook-paper-theme") === "light")
        setPaperTheme("light");
    } catch {}
  }, []);
  const notesOpen = s.view === "workspace" && s.activeNode?.type === "page";
  const theme = notesOpen ? paperTheme : "dark";
  useEffect(() => {
    document.documentElement.dataset.vbookPaperTheme = theme;
    return () => {
      delete document.documentElement.dataset.vbookPaperTheme;
    };
  }, [theme]);
  function togglePaperTheme() {
    const next = paperTheme === "dark" ? "light" : "dark";
    setPaperTheme(next);
    try {
      localStorage.setItem("vbook-paper-theme", next);
    } catch {}
  }
  return (
    <>
      <div
        id="mobile-backdrop"
        className={"mobile-backdrop" + (s.mobileOpen ? " open" : "")}
        onClick={() => s.setMobile(false)}
      />
      <div className="app-shell" data-paper-theme={theme}>
        <Sidebar />
        <main className="main-workspace">
          <Topbar
            paperTheme={paperTheme}
            onTogglePaperTheme={togglePaperTheme}
          />
          <FormattingToolbar />
          <WorkspaceCanvas />
        </main>
      </div>
      <WorkspaceModals />
      <Toast />
    </>
  );
}
export default function WorkspaceApp() {
  const [store] = useState(() => new WorkspaceController());
  useEffect(() => {
    void store.start();
    const unload = (e: BeforeUnloadEvent) => {
      if (store.shouldWarn) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const hidden = () => {
      if (document.visibilityState === "hidden" && store.ready)
        void store.storage.flush().catch(() => {});
      else if (document.visibilityState === "visible") {
        store.tickFocus();
        void store.pullLatest();
      }
    };
    const focus = () => {
      store.tickFocus();
      void store.pullLatest();
    };
    const stopFocusDeadline = watchFocusDeadline(store);
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void store.pullLatest();
    }, 60000);
    const paste = (e: ClipboardEvent) => {
      if (
        !store.canEdit ||
        store.view !== "workspace" ||
        !store.activePage?.blocks
      )
        return;
      for (const item of Array.from(e.clipboardData?.items || [])) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            store.pasteImage(file);
          }
          break;
        }
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("paste", paste);
    window.addEventListener("focus", focus);
    window.addEventListener("online", focus);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("paste", paste);
      window.removeEventListener("focus", focus);
      window.removeEventListener("online", focus);
      clearInterval(poll);
      stopFocusDeadline();
      void store.dispose();
    };
  }, [store]);
  return (
    <WorkspaceProvider store={store}>
      <Shell />
    </WorkspaceProvider>
  );
}
