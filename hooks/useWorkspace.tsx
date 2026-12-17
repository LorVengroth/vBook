"use client";
import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { WorkspaceController } from "@/lib/workspace/controller";
const Context = createContext<WorkspaceController | null>(null);
export function WorkspaceProvider({
  store,
  children,
}: {
  store: WorkspaceController;
  children: ReactNode;
}) {
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const store = useContext(Context);
  if (!store) throw Error("WorkspaceProvider missing.");
  useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  return store;
}
