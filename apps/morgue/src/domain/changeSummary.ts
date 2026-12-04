import type { Claim } from "@spectral/schema";

export interface ChangeLine {
  kind: "claim" | "verdict" | "cannotEstablish";
  text: string;
}

export interface AnswerView {
  verdict: string;
  claims: Claim[];
  cannotEstablish: string[];
}

/**
 * Differences between two answers (Req 9.6, 9.7, 9.8).
 *
 * Callers pass the live classifier findings (stable claim ids such as oom, probe, rollout) as
 * `claims` and `verdict`. LLM claim ids are numbered fresh per answer and must not be diffed.
 *
 * Design choice: Property 6 says one claim line per "before" claim, but also
 * requires [] for identical answers. Both hold only if a claim line is emitted
 * when the level changed or the claim was removed; unchanged claims produce no
 * line. The "No change" text (Req 9.9) is rendered by the UI, not here.
 */
export function diffAnswers(before: AnswerView, after: AnswerView): ChangeLine[] {
  const lines: ChangeLine[] = [];
  const afterById = new Map(after.claims.map((c) => [c.id, c]));

  for (const claim of before.claims) {
    const next = afterById.get(claim.id);
    if (next === undefined) {
      lines.push({ kind: "claim", text: `${claim.id}: ${claim.level} -> gone` });
    } else if (next.level !== claim.level) {
      lines.push({ kind: "claim", text: `${claim.id}: ${claim.level} -> ${next.level}` });
    }
  }

  if (before.verdict !== after.verdict) {
    lines.push({ kind: "verdict", text: `verdict: ${before.verdict} -> ${after.verdict}` });
  }

  const had = new Set(before.cannotEstablish);
  for (const entry of after.cannotEstablish) {
    if (!had.has(entry)) lines.push({ kind: "cannotEstablish", text: entry });
  }

  return lines;
}
