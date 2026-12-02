import type { Claim } from "@spectral/schema";

/** Activating the selected claim clears it; activating any other claim selects it (Req 7.1, 7.8). */
export function toggleClaim(current: string | null, id: string): string | null {
  return current === id ? null : id;
}

/**
 * Maps each cited evidence ID that exists in the bundle to the claim's quotes for it,
 * in citation order without duplicates. Absent IDs are omitted (they render as burned chips).
 */
export function citedEvidenceFor(
  claim: Pick<Claim, "citations"> | null | undefined,
  presentIds: ReadonlySet<string>,
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (!claim) return map;
  for (const { evidenceId, quote } of claim.citations) {
    if (!presentIds.has(evidenceId)) continue;
    const quotes = map.get(evidenceId) ?? [];
    if (!quotes.includes(quote)) quotes.push(quote);
    map.set(evidenceId, quotes);
  }
  return map;
}
