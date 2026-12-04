import { useMemo } from "react";
import type { EvidenceBundle } from "@spectral/schema";
import { DataContext, useMorgueData, type MorgueData } from "../data/DataContext.js";
import { LocalModeContext } from "../data/LocalModeContext.js";
import { IncidentPage } from "./IncidentPage.js";

/** A loader that never reaches the network. Local mode does not call it; this is a second guard. */
const NO_LOADER: MorgueData["loader"] = {
  loadBundles: async () => ({ bundles: [], rejected: [] }),
  loadAnswerIndex: async () => ({ ok: false, file: "local", issues: ["not available for a local bundle"] }),
  loadAnswer: async (file) => ({ ok: false, file, issues: ["not available for a local bundle"] }),
};

/** The normal IncidentPage for a bundle opened from a file, in rules-only mode. */
export function LocalIncident({ bundle }: { bundle: EvidenceBundle }) {
  const outer = useMorgueData();
  const value = useMemo<MorgueData>(
    () => ({ bundles: [], rejected: [], answerIndex: outer.answerIndex, loader: NO_LOADER }),
    [outer.answerIndex],
  );
  return (
    <LocalModeContext.Provider value={true}>
      <DataContext.Provider value={value}>
        <IncidentPage bundle={bundle} />
      </DataContext.Provider>
    </LocalModeContext.Provider>
  );
}
