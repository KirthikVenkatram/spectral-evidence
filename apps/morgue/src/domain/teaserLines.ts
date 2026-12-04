import type { AnswerIndex, ClaimLevel, PrecomputedAnswer } from "@spectral/schema";
import { headlineClaim } from "./headlineClaim";

export interface TeaserLine {
  evidenceId: string;
  verdict: string;
  level: ClaimLevel | null;
}

/**
 * One line per single-burn Answer_Index entry for `bundleId` whose verdict differs from the
 * full-variant verdict, plus the entry for `extraEvidenceId` even when unchanged. Entries whose
 * answer file is missing are skipped. One line per evidence id (first entry wins). Never throws.
 */
export function teaserLines(
  index: AnswerIndex,
  bundleId: string,
  answerByFile: (file: string) => PrecomputedAnswer | undefined,
  extraEvidenceId: string,
): TeaserLine[] {
  try {
    const entries = index.filter((e) => e.bundleId === bundleId);
    const full = entries.find((e) => e.removedEvidenceId === null);
    const seen = new Set<string>();
    const out: TeaserLine[] = [];
    for (const entry of entries) {
      const id = entry.removedEvidenceId;
      if (id === null || seen.has(id)) continue;
      const changed = full !== undefined && entry.verdict !== full.verdict;
      if (!changed && id !== extraEvidenceId) continue;
      const answer = answerByFile(entry.file);
      if (!answer) continue;
      seen.add(id);
      const claim = answer.answer.silent ? undefined : headlineClaim(answer.answer.claims);
      out.push({ evidenceId: id, verdict: entry.verdict, level: claim ? claim.level : null });
    }
    return out;
  } catch {
    return [];
  }
}

/** "Burn <id> → <VERDICT> · <level>", without the level suffix when no claim cites. */
export function formatTeaserLine(line: TeaserLine): string {
  const base = `Burn ${line.evidenceId} → ${line.verdict}`;
  return line.level === null ? base : `${base} · ${line.level}`;
}
