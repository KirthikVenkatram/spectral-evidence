import type { Claim, ClaimLevel } from "@spectral/schema";

const LEVEL_RANK: Record<ClaimLevel, number> = { confirmed: 2, probable: 1, hypothesis: 0 };

/** The strongest claim of an answer; the first one wins a tie. */
export function headlineClaim(claims: readonly Claim[]): Claim | undefined {
  let best: Claim | undefined;
  for (const c of claims) if (!best || LEVEL_RANK[c.level] > LEVEL_RANK[best.level]) best = c;
  return best;
}
