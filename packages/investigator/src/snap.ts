import type { Claim, EvidenceBundle } from "@spectral/schema";

/** Whitespace-collapsed view of `content`, with the original offsets of each collapsed character. */
function collapse(content: string): { text: string; starts: number[]; ends: number[] } {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  while (i < content.length) {
    if (/\s/.test(content[i]!)) {
      const start = i;
      while (i < content.length && /\s/.test(content[i]!)) i++;
      text += " ";
      starts.push(start);
      ends.push(i);
    } else {
      text += content[i];
      starts.push(i);
      ends.push(i + 1);
      i++;
    }
  }
  return { text, starts, ends };
}

/**
 * Returns the one substring of `content` that equals `quote` once whitespace runs are collapsed on both
 * sides, exactly as it appears in `content`. Returns undefined when the quote already matches verbatim,
 * is blank, or has zero or several such matches. No other normalization is applied.
 */
export function snapQuote(content: string, quote: string): string | undefined {
  if (quote.trim() === "" || content.includes(quote)) return undefined;
  const wanted = quote.replace(/\s+/g, " ");
  const view = collapse(content);

  let found = -1;
  for (let at = view.text.indexOf(wanted); at !== -1; at = view.text.indexOf(wanted, at + 1)) {
    if (found !== -1) return undefined; // ambiguous
    found = at;
  }
  if (found === -1) return undefined;
  return content.slice(view.starts[found]!, view.ends[found + wanted.length - 1]!);
}

/** Snaps every citation quote of `claims` against the cited evidence of `bundle`. Returns new claims and a count. */
export function snapClaims(
  bundle: EvidenceBundle,
  claims: readonly Claim[],
): { claims: Claim[]; snapped: number } {
  const byId = new Map(bundle.evidence.map((e) => [e.id, e.content]));
  let snapped = 0;
  const out = claims.map((claim) => ({
    ...claim,
    citations: claim.citations.map((citation) => {
      const content = byId.get(citation.evidenceId);
      if (content === undefined) return citation;
      const replacement = snapQuote(content, citation.quote);
      if (replacement === undefined) return citation;
      snapped += 1;
      return { ...citation, quote: replacement };
    }),
  }));
  return { claims: out, snapped };
}
