import type { Claim, ClaimLevel } from "@spectral/schema";

export const LEVELS_LOW_TO_HIGH: readonly ClaimLevel[] = ["hypothesis", "probable", "confirmed"];

/** 0 for hypothesis, 1 for probable, 2 for confirmed. */
export function levelIndex(level: ClaimLevel): number {
  return LEVELS_LOW_TO_HIGH.indexOf(level);
}

/** Every evidence ID cited by any of the claims. */
export function citedIdSet(claims: readonly Pick<Claim, "citations">[]): Set<string> {
  const ids = new Set<string>();
  for (const claim of claims) for (const c of claim.citations) ids.add(c.evidenceId);
  return ids;
}

/**
 * One short line for the dial: the claim's level and the first evidence IDs it cites,
 * for example "probable, by E009 and E006". Built only from the claim's own fields, and never
 * repeats the claim text. Undefined when there is no claim.
 */
export function claimSummary(claim: Pick<Claim, "level" | "citations"> | undefined): string | undefined {
  if (!claim) return undefined;
  const ids: string[] = [];
  for (const c of claim.citations) if (!ids.includes(c.evidenceId)) ids.push(c.evidenceId);
  const shown = ids.slice(0, 2);
  return shown.length === 0 ? claim.level : `${claim.level}, by ${shown.join(" and ")}`;
}

/** Every distinct quote the claims cite from the evidence item, in claim order. */
export function citedQuotesFor(claims: readonly Pick<Claim, "citations">[], evidenceId: string): string[] {
  const quotes: string[] = [];
  for (const claim of claims)
    for (const c of claim.citations) if (c.evidenceId === evidenceId && !quotes.includes(c.quote)) quotes.push(c.quote);
  return quotes;
}

/** IDs of the claims that cite the evidence item, in claim order. */
export function claimIdsCiting(claims: readonly Pick<Claim, "id" | "citations">[], evidenceId: string): string[] {
  return claims.filter((c) => c.citations.some((x) => x.evidenceId === evidenceId)).map((c) => c.id);
}
