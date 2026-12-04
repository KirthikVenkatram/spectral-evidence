import type { EvidenceBundle } from "@spectral/schema";

export interface CaseStats {
  present: number;
  missing: number;
  redacted: number;
}

/** Counts shown on the incident chips and on the home evidence bar (Req 3.5, 11.7). */
export function caseStats(bundle: EvidenceBundle): CaseStats {
  return {
    present: bundle.evidence.length,
    missing: bundle.missingEvidence.length,
    redacted: bundle.redaction.redactedCount,
  };
}

/** Share of expected evidence that was captured, 0 to 100. */
export function evidenceShare(stats: Pick<CaseStats, "present" | "missing">): number {
  const total = stats.present + stats.missing;
  return total === 0 ? 0 : Math.round((stats.present / total) * 100);
}

const GRIMSTONE = /ravenbank|grimstone/i;

/**
 * The Grimstone case: the first Grimstone bundle of an already sorted list, preferring the one whose
 * trigger is container_terminated (the payments-worker OOM), else the first bundle.
 */
export function pickGrimstone<T extends Pick<EvidenceBundle, "namespace" | "pod"> & { trigger?: string }>(
  sorted: readonly T[],
): T | null {
  const matches = sorted.filter((b) => GRIMSTONE.test(b.namespace) || GRIMSTONE.test(b.pod.name));
  return matches.find((b) => b.trigger === "container_terminated") ?? matches[0] ?? sorted[0] ?? null;
}

/** True when the bundle is the one `pickGrimstone` would choose. */
export function isGrimstone(bundle: Pick<EvidenceBundle, "namespace" | "pod">): boolean {
  return GRIMSTONE.test(bundle.namespace) || GRIMSTONE.test(bundle.pod.name);
}

export type VerdictTone = "rose" | "grey" | "amber" | "blue" | "violet";

/** Pill colour per verdict word (home mockup colours). */
export function verdictTone(verdict: string): VerdictTone {
  switch (verdict) {
    case "OOM":
      return "rose";
    case "PROBE":
      return "amber";
    case "IMAGE":
      return "blue";
    case "ROLLOUT":
      return "violet";
    default:
      return "grey";
  }
}
