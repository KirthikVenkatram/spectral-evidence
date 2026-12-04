import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { EvidenceBundle } from "@spectral/schema";

export const NOT_STORED_NOTICE = "Local bundles aren't stored. Drop the file again.";

export interface LocalStore {
  get: (bundleId: string) => EvidenceBundle | undefined;
  open: (bundle: EvidenceBundle) => void;
  /** Status message for the home screen (for example after a refresh on a local route). */
  notice: string | null;
  setNotice: (notice: string | null) => void;
}

/** Used when a screen is rendered without the provider (for example in isolated tests): holds nothing. */
const EMPTY_STORE: LocalStore = { get: () => undefined, open: () => {}, notice: null, setNotice: () => {} };

const LocalStoreContext = createContext<LocalStore>(EMPTY_STORE);

/**
 * Holds opened bundles in memory for this page load only. No storage API is used:
 * a reload empties it (never persisted).
 */
export function LocalStoreProvider({ children }: { children: ReactNode }) {
  const bundles = useRef(new Map<string, EvidenceBundle>());
  const [notice, setNotice] = useState<string | null>(null);
  const get = useCallback((id: string) => bundles.current.get(id), []);
  const open = useCallback((bundle: EvidenceBundle) => {
    bundles.current.set(bundle.bundleId, bundle);
  }, []);
  const value = useMemo(() => ({ get, open, notice, setNotice }), [get, open, notice]);
  return <LocalStoreContext.Provider value={value}>{children}</LocalStoreContext.Provider>;
}

export function useLocalStore(): LocalStore {
  return useContext(LocalStoreContext);
}
