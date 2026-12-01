import type { EvidenceBundle } from "./bundle.js";
import type { ParseIssue } from "./parse.js";

export const REMOVED_REASON = "removed in Evidence Challenge";

export type ChallengeResult =
  | { success: true; data: EvidenceBundle }
  | { success: false; issues: ParseIssue[] };

/**
 * Return a new bundle without one evidence item and its manifest entry, and record the removal
 * in `missingEvidence`. The input is not mutated and remaining IDs are not renumbered.
 * Returns a failure result, never throws, when the ID is not in the bundle.
 */
export function withoutEvidence(bundle: EvidenceBundle, evidenceId: string): ChallengeResult {
  const removed = bundle.evidence.find((item) => item.id === evidenceId);
  if (removed === undefined) {
    return { success: false, issues: [{ path: "evidenceId", message: `No evidence item with id ${evidenceId}` }] };
  }

  const copy = structuredClone(bundle);
  return {
    success: true,
    data: {
      ...copy,
      evidence: copy.evidence.filter((item) => item.id !== evidenceId),
      missingEvidence: [...copy.missingEvidence, { kind: removed.kind, reason: REMOVED_REASON }],
      manifest: {
        ...copy.manifest,
        entries: copy.manifest.entries.filter((entry) => entry.evidenceId !== evidenceId),
      },
    },
  };
}
