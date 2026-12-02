import type { Claim, PrecomputedAnswer, Provenance } from "@spectral/schema";

/** What the Parchment renders. Shared by the Incident_Page (producer) and Parchment (consumer). */
export type AnswerView = {
  verdict: string;
  claims: Claim[];
  cannotEstablish: string[];
  silent: boolean;
  /** Null for Rules_Only answers, which have no model provenance. */
  provenance: Provenance | null;
  rulesOnly: boolean;
};

/** Alias used by the Parchment props contract: `{ answer: DisplayedAnswerView; ... }`. */
export type DisplayedAnswerView = AnswerView;

/** Minimal structural shape of classifier Findings (avoids a classifier import here). */
export interface FindingsLike {
  verdict: string;
  claims: readonly Claim[];
  cannotEstablish: readonly string[];
}

export function fromPrecomputed(pre: PrecomputedAnswer): AnswerView {
  return {
    verdict: pre.answer.verdict,
    claims: [...pre.answer.claims],
    cannotEstablish: [...pre.answer.cannotEstablish],
    silent: pre.answer.silent,
    provenance: pre.provenance,
    rulesOnly: false,
  };
}

export function fromFindings(findings: FindingsLike): AnswerView {
  return {
    verdict: findings.verdict,
    claims: [...findings.claims],
    cannotEstablish: [...findings.cannotEstablish],
    silent: false,
    provenance: null,
    rulesOnly: true,
  };
}
