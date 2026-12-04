import type { AnswerIndex, ClaimLevel, EvidenceBundle, PrecomputedAnswer } from "@spectral/schema";
import { burn, initChallenge } from "./challenge";
import { classifySafely } from "./liveVerdict";
import { verdictClaim } from "./verdictClaim";

export interface TeaserLine {
  evidenceId: string;
  verdict: string;
  level: ClaimLevel | null;
}

/**
 * The level the verdict tile shows after burning `evidenceId` from `bundle`: the level of the
 * classifier claim behind the classifier verdict. Null when no claim supports it or the burn fails.
 */
export function burnedVerdictLevel(bundle: EvidenceBundle, evidenceId: string): ClaimLevel | null {
  try {
    const next = burn(initChallenge(bundle), evidenceId);
    if (next.lastIssue !== null) return null;
    const findings = classifySafely(next.workingBundle);
    return verdictClaim(findings.verdict, findings.claims)?.level ?? null;
  } catch {
    return null;
  }
}

/**
 * One line per single-burn Answer_Index entry for `bundleId` whose verdict differs from the
 * full-variant verdict, plus the entry for `extraEvidenceId` even when unchanged. Entries whose
 * answer file is missing are skipped. One line per evidence id (first entry wins). Never throws.
 * The level comes from `levelAfterBurn` (the classifier verdict of the burned bundle, see
 * `burnedVerdictLevel`), never from the answer's claims, so a line always agrees with the verdict tile.
 */
export function teaserLines(
  index: AnswerIndex,
  bundleId: string,
  answerByFile: (file: string) => PrecomputedAnswer | undefined,
  extraEvidenceId: string,
  levelAfterBurn: (evidenceId: string) => ClaimLevel | null,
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
      if (!answerByFile(entry.file)) continue;
      seen.add(id);
      out.push({ evidenceId: id, verdict: entry.verdict, level: levelAfterBurn(id) });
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
