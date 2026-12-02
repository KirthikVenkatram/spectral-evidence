import { classify, type Findings } from "@spectral/classifier";
import type { EvidenceBundle } from "@spectral/schema";

export const COULD_NOT_CLASSIFY = "could not be classified";

export interface UnclassifiedFindings {
  verdict: "UNKNOWN";
  claims: [];
  cannotEstablish: [typeof COULD_NOT_CLASSIFY];
}

/** Runs `classify`; a throw becomes UNKNOWN so one bad bundle cannot break the home screen (3.8). */
export function classifySafely(bundle: EvidenceBundle): Findings | UnclassifiedFindings {
  try {
    return classify(bundle);
  } catch {
    return { verdict: "UNKNOWN", claims: [], cannotEstablish: [COULD_NOT_CLASSIFY] };
  }
}

type DrawerKey = Pick<EvidenceBundle, "collectedAt"> & { pod: Pick<EvidenceBundle["pod"], "name"> };

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Drawer order: `collectedAt` newest first, then pod name ascending (3.9). */
export function drawerSort(a: DrawerKey, b: DrawerKey): number {
  const ta = Date.parse(a.collectedAt);
  const tb = Date.parse(b.collectedAt);
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return tb - ta;
  if (Number.isNaN(ta) || Number.isNaN(tb)) {
    const byText = compareText(b.collectedAt, a.collectedAt);
    if (byText !== 0) return byText;
  }
  return compareText(a.pod.name, b.pod.name);
}
