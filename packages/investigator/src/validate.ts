import { validateCitations, type Answer, type CitationIssue, type EvidenceBundle } from "@spectral/schema";
import type { Findings } from "@spectral/classifier";

export interface ValidationInput {
  /** Parsed model answer. */
  parsed: Answer;
  /** Redacted bundle, the same one used to build the prompt. */
  bundle: EvidenceBundle;
  findings: Findings;
  question: string;
}

export type ValidationOutcome = { ok: true; answer: Answer } | { ok: false; messages: string[] };

const SILENT = "SILENT";

function describeIssue(issue: CitationIssue): string {
  switch (issue.reason) {
    case "no_citations":
      return `Claim ${issue.claimId} has no citations.`;
    case "unknown_evidence":
      return `Claim ${issue.claimId} cites evidence ${issue.evidenceId}, which does not exist in the bundle.`;
    case "quote_not_found":
      return `Claim ${issue.claimId} cites evidence ${issue.evidenceId} with a quote that does not appear verbatim in that evidence.`;
  }
}

/**
 * Validates one parsed attempt against the bundle and the Classifier's findings.
 * Any failure fails the whole attempt; individual claims are never dropped.
 */
export function validateAttempt(input: ValidationInput): ValidationOutcome {
  const { parsed, bundle, findings, question } = input;
  const messages: string[] = [];

  const citations = validateCitations(bundle, parsed.claims);
  if (!citations.ok) messages.push(...citations.issues.map(describeIssue));

  if (!parsed.silent && parsed.claims.length === 0) {
    messages.push("A non-silent answer must contain at least one claim.");
  }
  if (parsed.verdict !== findings.verdict && parsed.verdict !== SILENT) {
    messages.push(`Verdict "${parsed.verdict}" must be either "${findings.verdict}" or "${SILENT}".`);
  }
  if (parsed.silent && parsed.verdict !== SILENT) {
    messages.push(`A silent answer must have verdict "${SILENT}", not "${parsed.verdict}".`);
  }

  if (messages.length > 0) return { ok: false, messages };

  const seen = new Set(parsed.cannotEstablish);
  const cannotEstablish = [...parsed.cannotEstablish];
  for (const entry of findings.cannotEstablish) {
    if (!seen.has(entry)) {
      seen.add(entry);
      cannotEstablish.push(entry);
    }
  }

  return { ok: true, answer: { ...parsed, question, cannotEstablish } };
}
