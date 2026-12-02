import type { Claim, ClaimLevel, EvidenceBundle } from "@spectral/schema";
import { buildCannotEstablish } from "./cannotEstablish.js";
import { Findings } from "./findings.js";
import { RULES } from "./rules/registry.js";
import type { NamedRule, RuleOutput, RuleResult, VerdictCandidate } from "./rules/types.js";
import { deriveVerdict } from "./verdict.js";

const LEVEL_ORDER: Record<ClaimLevel, number> = { confirmed: 0, probable: 1, hypothesis: 2 };

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toClaim(r: RuleResult): Claim {
  return {
    id: r.id,
    text: r.text,
    level: r.level,
    citations: r.citations.map((c) => ({ ...c })),
  };
}

/**
 * Internal. Runs the given Rules, each in its own try/catch. A Rule that throws
 * loses all its output (Claim, Verdict candidate, notes) and adds
 * `rule <name> could not be evaluated` to cannotEstablish. Nothing else is
 * caught: `Findings.parse` errors surface to the caller.
 */
export function classifyWith(bundle: EvidenceBundle, rules: readonly NamedRule[]): Findings {
  const outputs: RuleOutput[] = [];
  const failedRules: string[] = [];
  for (const rule of rules) {
    let output: RuleOutput;
    try {
      output = rule.run(bundle);
    } catch {
      failedRules.push(rule.name);
      continue;
    }
    outputs.push(output);
  }

  const claims = outputs
    .flatMap((o) => (o.claim ? [toClaim(o.claim)] : []))
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || compareCodeUnits(a.id, b.id));
  const candidates = outputs.flatMap((o): VerdictCandidate[] => (o.verdictCandidate ? [o.verdictCandidate] : []));
  const notes = outputs.flatMap((o) => o.notes ?? []);

  return Findings.parse({
    verdict: deriveVerdict(candidates),
    claims,
    cannotEstablish: buildCannotEstablish(bundle, { notes, failedRules }),
  });
}

/**
 * Classifies a bundle into cited findings. Runs all six Rules independently
 * and never mutates the bundle.
 */
export function classify(bundle: EvidenceBundle): Findings {
  return classifyWith(bundle, RULES);
}
