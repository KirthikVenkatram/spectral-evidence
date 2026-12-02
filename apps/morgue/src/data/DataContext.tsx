import { createContext, useContext } from "react";
import type { AnswerIndex, EvidenceBundle } from "@spectral/schema";
import type { DataLoader, RejectedFile } from "./loader.js";

/** Validated data available to every screen once loading has finished. */
export interface MorgueData {
  /** Bundles that passed `parseBundle` and `verifyManifest`. */
  bundles: EvidenceBundle[];
  /** Bundles that failed validation; shown as a notice, never rendered (2.5). */
  rejected: RejectedFile[];
  answerIndex: AnswerIndex;
  /** Session-cached loader; screens use it to fetch Precomputed_Answers on demand (2.8). */
  loader: DataLoader;
}

export const DataContext = createContext<MorgueData | null>(null);

export function useMorgueData(): MorgueData {
  const value = useContext(DataContext);
  if (!value) throw new Error("useMorgueData must be used inside <App>");
  return value;
}
