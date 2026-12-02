import type { Claim } from "./answer.js";
import type { EvidenceBundle } from "./bundle.js";

export type CitationIssue = {
  claimId: string;
  /** Index of the failing citation, or null for a claim with no citations. */
  citationIndex: number | null;
  /** Cited evidence ID, or null for a claim with no citations. */
  evidenceId: string | null;
  reason: "unknown_evidence" | "quote_not_found" | "no_citations";
};

export type CitationResult = { ok: true } | { ok: false; issues: CitationIssue[] };

/**
 * Check that every citation names an evidence item in the bundle and quotes it verbatim
 * (plain, case-sensitive substring; an empty quote fails). Reports every issue in claim order,
 * then citation order. Never throws and never mutates its inputs.
 */
export function validateCitations(bundle: EvidenceBundle, claims: readonly Claim[]): CitationResult {
  const byId = new Map(bundle.evidence.map((item) => [item.id, item] as const));
  const issues: CitationIssue[] = [];

  for (const claim of claims) {
    if (claim.citations.length === 0) {
      issues.push({ claimId: claim.id, citationIndex: null, evidenceId: null, reason: "no_citations" });
      continue;
    }
    claim.citations.forEach((citation, citationIndex) => {
      const item = byId.get(citation.evidenceId);
      if (item === undefined) {
        issues.push({ claimId: claim.id, citationIndex, evidenceId: citation.evidenceId, reason: "unknown_evidence" });
      } else if (citation.quote === "" || !item.content.includes(citation.quote)) {
        issues.push({ claimId: claim.id, citationIndex, evidenceId: citation.evidenceId, reason: "quote_not_found" });
      }
    });
  }

  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}
