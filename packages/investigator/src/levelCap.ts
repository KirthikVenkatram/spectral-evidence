import type { Answer, Claim, ClaimLevel } from "@spectral/schema";

const RANK: Record<ClaimLevel, number> = {
  hypothesis: 0,
  probable: 1,
  confirmed: 2,
};

/**
 * Weakest-link cap. For each evidence ID the claim cites, take the highest level among
 * Classifier_Claims that cite that ID ("hypothesis" when none do). The cap is the lowest of
 * those per-ID values. A claim with no citations is capped at "hypothesis".
 */
export function computeLevelCap(
  claim: Claim,
  classifierClaims: readonly Claim[],
): ClaimLevel {
  const best = new Map<string, ClaimLevel>();
  for (const cc of classifierClaims) {
    for (const { evidenceId } of cc.citations) {
      const current = best.get(evidenceId) ?? "hypothesis";
      if (RANK[cc.level] > RANK[current]) best.set(evidenceId, cc.level);
    }
  }
  const cited = new Set(claim.citations.map((c) => c.evidenceId));
  if (cited.size === 0) return "hypothesis";
  let cap: ClaimLevel = "confirmed";
  for (const id of cited) {
    const level = best.get(id) ?? "hypothesis";
    if (RANK[level] < RANK[cap]) cap = level;
  }
  return cap;
}

/**
 * Returns a new Answer in which no claim's level exceeds its cap. Only `level`
 * may differ from the input; the input is never mutated.
 */
export function applyLevelCap(
  answer: Answer,
  classifierClaims: readonly Claim[],
): { answer: Answer; changed: boolean } {
  let changed = false;
  const claims = answer.claims.map((claim) => {
    const cap = computeLevelCap(claim, classifierClaims);
    if (RANK[claim.level] > RANK[cap]) {
      changed = true;
      return { ...claim, level: cap };
    }
    return { ...claim };
  });
  return { answer: { ...answer, claims }, changed };
}
