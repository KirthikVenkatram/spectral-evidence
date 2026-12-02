import {
  withoutEvidence,
  type AnswerIndex,
  type EvidenceBundle,
  type PrecomputedAnswer,
} from "@spectral/schema";
import { classifySafely } from "./liveVerdict";

/**
 * Evidence Challenge state. In memory only: never persisted to
 * localStorage or sessionStorage (9.17).
 */
export interface ChallengeState {
  /** Original, loaded bundle. Never mutated. */
  bundle: EvidenceBundle;
  /** Ordered Burned_Set, in the order items were burned. */
  burnedIds: string[];
  workingBundle: EvidenceBundle;
  /** First issue message from a failed `withoutEvidence`, else null. */
  lastIssue: string | null;
}

export function initChallenge(bundle: EvidenceBundle): ChallengeState {
  return { bundle, burnedIds: [], workingBundle: bundle, lastIssue: null };
}

/** Pure reducer. On failure, burnedIds and workingBundle are unchanged and lastIssue is set (9.13). */
export function burn(state: ChallengeState, evidenceId: string): ChallengeState {
  const result = withoutEvidence(state.workingBundle, evidenceId);
  if (!result.success) {
    return { ...state, lastIssue: result.issues[0]?.message ?? "Evidence could not be burned" };
  }
  return {
    ...state,
    burnedIds: [...state.burnedIds, evidenceId],
    workingBundle: result.data,
    lastIssue: null,
  };
}

export function restoreAll(state: ChallengeState): ChallengeState {
  return initChallenge(state.bundle);
}

export type DisplayedAnswer =
  | { kind: "precomputed"; answer: PrecomputedAnswer }
  | { kind: "rulesOnly"; findings: ReturnType<typeof classifySafely> };

/**
 * Exact-single-burn rule (9.4, 9.5). A precomputed variant is shown only for zero burns
 * (entry with removedEvidenceId null) or exactly one burn matching an entry's removedEvidenceId,
 * and only when that answer is loaded. Everything else is rules-only on the working bundle.
 */
export function selectDisplayedAnswer(
  state: ChallengeState,
  question: string,
  bundleId: string,
  index: AnswerIndex,
  answerByFile: (file: string) => PrecomputedAnswer | undefined,
): DisplayedAnswer {
  if (state.burnedIds.length <= 1) {
    const removed = state.burnedIds[0] ?? null;
    const entry = index.find(
      (e) => e.bundleId === bundleId && e.question === question && e.removedEvidenceId === removed,
    );
    const answer = entry ? answerByFile(entry.file) : undefined;
    if (answer) return { kind: "precomputed", answer };
  }
  return { kind: "rulesOnly", findings: classifySafely(state.workingBundle) };
}
