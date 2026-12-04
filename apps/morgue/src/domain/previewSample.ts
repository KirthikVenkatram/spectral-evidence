import type { ClaimLevel, EvidenceBundle } from "@spectral/schema";
import { burn, initChallenge } from "./challenge.js";
import { levelIndex } from "./claimSource.js";
import { classifySafely } from "./liveVerdict.js";

export interface PreviewBurn {
  evidenceId: string;
  /** What happened to the first claim and the verdict when this evidence was burned. */
  outcome: "verdict-changed" | "certainty-drops" | "claim-gone" | "no-change";
  text: string;
}

export interface PreviewSample {
  verdict: string;
  claimText: string | null;
  level: ClaimLevel | null;
  burns: PreviewBurn[];
}

/**
 * A sample Evidence Challenge for the home preview card (Req 11.5), computed in the
 * browser with the same `burn` and classifier the incident page uses. It reads the
 * first claim's first two cited evidence items, burns each alone, and reports what
 * changed. Returns null when the classifier has no claim to challenge.
 */
export function previewSample(bundle: EvidenceBundle): PreviewSample | null {
  const full = classifySafely(bundle);
  const first = full.claims[0];
  if (!first) return null;

  const ids: string[] = [];
  for (const c of first.citations) if (!ids.includes(c.evidenceId)) ids.push(c.evidenceId);

  const burns: PreviewBurn[] = [];
  for (const evidenceId of ids.slice(0, 2)) {
    const next = burn(initChallenge(bundle), evidenceId);
    if (next.lastIssue !== null) continue;
    const after = classifySafely(next.workingBundle);
    const same = after.claims.find((c) => c.id === first.id);
    if (after.verdict !== full.verdict) {
      burns.push({ evidenceId, outcome: "verdict-changed", text: `verdict ${full.verdict} → ${after.verdict}` });
    } else if (!same) {
      burns.push({ evidenceId, outcome: "claim-gone", text: "the spirits can't tell" });
    } else if (levelIndex(same.level) < levelIndex(first.level)) {
      burns.push({ evidenceId, outcome: "certainty-drops", text: `certainty drops to ${same.level}` });
    } else {
      burns.push({ evidenceId, outcome: "no-change", text: "no change" });
    }
  }
  return { verdict: full.verdict, claimText: first.text, level: first.level, burns };
}
