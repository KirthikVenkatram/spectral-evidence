import type { AnswerIndex } from "@spectral/schema";

/**
 * Distinct questions for a bundle whose index entry has no removed evidence,
 * in first-seen order.
 */
export function presetQuestions(index: AnswerIndex, bundleId: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of index) {
    if (entry.bundleId !== bundleId || entry.removedEvidenceId !== null) continue;
    if (seen.has(entry.question)) continue;
    seen.add(entry.question);
    out.push(entry.question);
  }
  return out;
}
