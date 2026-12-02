import type { EvidenceBundle } from "@spectral/schema";
import type { DeletedRuleResult } from "./types.js";

const CLAIM_TEXT = "the pod was deleted: recorded evidence states the pod no longer exists";

/**
 * Matches text that says the pod is gone, e.g. `pod "x" not found`,
 * `the pod no longer exists`, `pod was deleted`. The match is a verbatim
 * substring of the item content, so it is used directly as the quote.
 */
const NO_LONGER_EXISTS =
  /\bpods?\b[^\r\n]{0,120}?\b(?:not found|no longer exists?|(?:was |been |is |got )?deleted)\b|\bno longer exists?\b/i;

/** Application logs are not evidence about the pod's own existence. */
const SKIPPED_KINDS = new Set(["previous_logs", "current_logs"]);

export function deletedRule(bundle: EvidenceBundle): DeletedRuleResult {
  const verdictCandidate = bundle.trigger === "pod_deleted";

  let best: { id: string; quote: string } | undefined;
  for (const item of bundle.evidence) {
    if (SKIPPED_KINDS.has(item.kind)) continue;
    const match = NO_LONGER_EXISTS.exec(item.content);
    if (!match) continue;
    if (best === undefined || item.id < best.id) best = { id: item.id, quote: match[0] };
  }

  if (best === undefined) return { verdictCandidate };

  return {
    verdictCandidate,
    claim: {
      id: "deleted",
      level: "confirmed",
      text: CLAIM_TEXT,
      citations: [{ evidenceId: best.id, quote: best.quote }],
      category: "DELETED",
    },
  };
}

export const deleted = deletedRule;
