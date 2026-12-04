import { createContext, useContext } from "react";

/**
 * True inside the page of a bundle opened from a file. Default false, so built-in
 * pages behave as before. In local mode no precomputed answer is ever requested.
 */
export const LocalModeContext = createContext(false);

export function useLocalMode(): boolean {
  return useContext(LocalModeContext);
}
