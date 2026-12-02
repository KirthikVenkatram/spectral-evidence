import { validateCitations, type Answer, type CitationIssue, type EvidenceBundle } from "@spectral/schema";
import type { Findings } from "@spectral/classifier";
import { normalizeCannotEstablish } from "./cannotEstablish.js";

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

const normalizeText = (t: string): string => t.trim().replace(/\s+/g, " ").toLowerCase();

/** Rejects model claims whose id or text duplicates a Classifier_Claim. */
function duplicateClassifierMessages(parsed: Answer, findings: Findings): string[] {
  const ids = new Set(findings.claims.map((c) => c.id));
  const texts = new Set(findings.claims.map((c) => normalizeText(c.text)));
  const messages: string[] = [];
  for (const claim of parsed.claims) {
    if (ids.has(claim.id)) {
      messages.push(`Claim ${claim.id} reuses a classifier claim id. Use a new id such as a1, a2.`);
    }
    if (texts.has(normalizeText(claim.text))) {
      messages.push(`Claim ${claim.id} copies the text of a classifier claim. Write it in your own words.`);
    }
  }
  return messages;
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

  messages.push(...duplicateClassifierMessages(parsed, findings));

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

  const cannotEstablish = normalizeCannotEstablish([...parsed.cannotEstablish, ...findings.cannotEstablish]);

  return { ok: true, answer: { ...parsed, question, cannotEstablish } };
}
