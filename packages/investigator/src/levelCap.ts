import type { Answer, Claim, ClaimLevel } from "@spectral/schema";

const RANK: Record<ClaimLevel, number> = {
  hypothesis: 0,
  probable: 1,
  confirmed: 2,
};

/**
 * Weakest-link cap over classifier-cited evidence only. For each evidence ID the claim cites
 * that at least one Classifier_Claim also cites, take the highest level among those
 * Classifier_Claims. The cap is the lowest of those values. Cited IDs that no Classifier_Claim
 * cites are supporting evidence and are ignored. A claim citing no classifier-cited ID is
 * capped at "hypothesis".
 */
export function computeLevelCap(
  claim: Claim,
  classifierClaims: readonly Claim[],
): ClaimLevel {
  const best = new Map<string, ClaimLevel>();
  for (const cc of classifierClaims) {
    for (const { evidenceId } of cc.citations) {
      const current = best.get(evidenceId);
      if (current === undefined || RANK[cc.level] > RANK[current]) best.set(evidenceId, cc.level);
    }
  }
  // Only IDs some classifier claim cites count. Other cited IDs are supporting evidence.
  const anchored = [...new Set(claim.citations.map((c) => c.evidenceId))].filter((id) => best.has(id));
  if (anchored.length === 0) return "hypothesis";
  let cap: ClaimLevel = "confirmed";
  for (const id of anchored) {
    const level = best.get(id)!;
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
