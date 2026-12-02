import type { ClaimLevel } from "@spectral/schema";
import type { Verdict } from "./findings.js";
import type { VerdictCandidate } from "./rules/types.js";

const LEVEL_RANK: Record<ClaimLevel, number> = { hypothesis: 0, probable: 1, confirmed: 2 };

/** Tie-break order when several categories share the highest level. */
const PRIORITY: readonly Verdict[] = ["OOM", "IMAGE", "PROBE", "DELETED", "ROLLOUT"];

/**
 * Derives the Verdict from Rule verdict candidates. Rules without a category
 * (node-memory) contribute no candidate. Returns UNKNOWN when there are no
 * candidates or the best level is hypothesis.
 */
export function deriveVerdict(candidates: readonly VerdictCandidate[]): Verdict {
  let bestRank = -1;
  for (const c of candidates) {
    if (c.category !== "UNKNOWN") bestRank = Math.max(bestRank, LEVEL_RANK[c.level]);
  }
  if (bestRank <= LEVEL_RANK.hypothesis) return "UNKNOWN";

  const tied = new Set(candidates.filter((c) => LEVEL_RANK[c.level] === bestRank).map((c) => c.category));
  return PRIORITY.find((p) => tied.has(p)) ?? "UNKNOWN";
}
