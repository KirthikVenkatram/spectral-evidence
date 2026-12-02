import { redact } from "@spectral/collector";
import type { EvidenceBundle } from "@spectral/schema";

/**
 * Redact every `evidence[].content` with the collector's rules.
 * Returns a new bundle and the number of items whose content changed. The input is never mutated.
 * Only `content` is rewritten; every other field, including the manifest, is carried over unchanged.
 */
export function redactEvidence(bundle: EvidenceBundle): { bundle: EvidenceBundle; changedCount: number } {
  let changedCount = 0;
  const evidence = bundle.evidence.map((item) => {
    const result = redact(item.content);
    if (result.text === item.content) return { ...item };
    changedCount += 1;
    return { ...item, content: result.text };
  });
  return { bundle: { ...bundle, evidence }, changedCount };
}
