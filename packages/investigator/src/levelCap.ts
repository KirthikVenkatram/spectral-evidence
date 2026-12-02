import type { Answer, Claim, ClaimLevel } from "@spectral/schema";

const RANK: Record<ClaimLevel, number> = {
  hypothesis: 0,
  probable: 1,
  confirmed: 2,
};

/**
 * Highest level among Classifier_Claims that share at least one cited evidence ID
 * with `claim`. "hypothesis" when none share an ID (including no Classifier_Claims).
 */
export function computeLevelCap(
  claim: Claim,
  classifierClaims: readonly Claim[],
): ClaimLevel {
  const cited = new Set(claim.citations.map((c) => c.evidenceId));
  let cap: ClaimLevel = "hypothesis";
  for (const cc of classifierClaims) {
    if (RANK[cc.level] <= RANK[cap]) continue;
    if (cc.citations.some((c) => cited.has(c.evidenceId))) cap = cc.level;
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
