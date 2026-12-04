import { useCallback, useEffect, useMemo, useState } from "react";
import type { AnswerIndex, EvidenceBundle, PrecomputedAnswer } from "@spectral/schema";
import { fromFindings, fromPrecomputed, type AnswerView } from "../components/answerView.js";
import type { DataLoader } from "../data/loader.js";
import {
  burn as burnState,
  initChallenge,
  restoreAll as restoreState,
  selectDisplayedAnswer,
  type ChallengeState,
} from "../domain/challenge.js";
import { diffAnswers, type ChangeLine } from "../domain/changeSummary.js";
import { toggleClaim } from "../domain/claimSelection.js";
import { classifySafely } from "../domain/liveVerdict.js";
import { presetQuestions } from "../domain/presetQuestions.js";
import { questionsWithFallback } from "../domain/genericQuestions.js";
import { useLocalMode } from "../data/LocalModeContext.js";

/** In-memory state for one open Incident_Page. Never persisted (9.17). */
export interface IncidentState {
  challenge: ChallengeState;
  question: string | null;
  /** The question the user last asked while nothing was burned; null before the first ask. */
  askedQuestion: string | null;
  askCount: number;
  selectedClaimId: string | null;
  /** Challenge state immediately before the latest successful burn; null when none. */
  before: ChallengeState | null;
}

export interface IncidentStateApi {
  state: IncidentState;
  questions: string[];
  /** Null until the user asks (and nothing is burned), or while a precomputed variant is loading. */
  displayed: AnswerView | null;
  loading: boolean;
  /** Names files that failed to load and the rules-only fallback, else null. */
  notice: string | null;
  burn: (evidenceId: string) => void;
  restoreAll: () => void;
  setQuestion: (question: string) => void;
  askCount: number;
  ask: () => void;
  selectedClaimId: string | null;
  toggle: (claimId: string) => void;
  /** Selects a claim (no toggle). */
  select: (claimId: string) => void;
  /** Change_Summary lines for the latest burn; null when no burn happened or the answer is still loading. */
  changeLines: ChangeLine[] | null;
  hasBurned: boolean;
  burnedIds: string[];
  lastIssue: string | null;
}

/** Local bundles fall back to the generic questions when none are preset for their id. */
function questionsFor(index: AnswerIndex, bundleId: string, local: boolean): string[] {
  return local ? questionsWithFallback(index, bundleId) : presetQuestions(index, bundleId);
}

function initialState(bundle: EvidenceBundle, index: AnswerIndex, local: boolean): IncidentState {
  return {
    challenge: initChallenge(bundle),
    question: questionsFor(index, bundle.bundleId, local)[0] ?? null,
    askedQuestion: null,
    askCount: 0,
    selectedClaimId: null,
    before: null,
  };
}

/** The Answer_Index file the exact-single-burn rule would show for this state, if any (9.4). */
function neededFile(
  c: ChallengeState,
  question: string | null,
  index: AnswerIndex,
  bundleId: string,
): string | null {
  if (c.burnedIds.length > 1 || question === null) return null;
  const removed = c.burnedIds[0] ?? null;
  const entry = index.find(
    (e) => e.bundleId === bundleId && e.question === question && e.removedEvidenceId === removed,
  );
  return entry?.file ?? null;
}

export function useIncidentState(
  bundle: EvidenceBundle,
  answerIndex: AnswerIndex,
  loader: DataLoader,
): IncidentStateApi {
  const local = useLocalMode();
  // In local mode the index is only used for question text. No answer file is ever looked up.
  const fileIndex = useMemo<AnswerIndex>(() => (local ? [] : answerIndex), [local, answerIndex]);
  const [stored, setStored] = useState<IncidentState>(() => initialState(bundle, answerIndex, local));
  const [cache, setCache] = useState<Record<string, PrecomputedAnswer>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});

  // Reset when the bundle changes (setState during render, before children see stale state).
  let state = stored;
  if (stored.challenge.bundle !== bundle) {
    state = initialState(bundle, answerIndex, local);
    setStored(state);
  }

  const questions = useMemo(
    () => questionsFor(answerIndex, bundle.bundleId, local),
    [answerIndex, bundle.bundleId, local],
  );
  const { challenge, question, before } = state;
  const hasBurned = challenge.burnedIds.length > 0;
  const hasAnswer = hasBurned || question === null || state.askedQuestion === question;

  const file = hasAnswer ? neededFile(challenge, question, fileIndex, bundle.bundleId) : null;
  const beforeFile =
    hasAnswer && before ? neededFile(before, question, fileIndex, bundle.bundleId) : null;

  // Load the precomputed variants the current and previous states call for.
  useEffect(() => {
    for (const f of [file, beforeFile]) {
      if (f === null || cache[f] || failed[f] !== undefined) continue;
      void loader.loadAnswer(f).then((result) => {
        if (result.ok) setCache((c) => ({ ...c, [f]: result.value }));
        else setFailed((x) => ({ ...x, [f]: `Could not load ${result.file}: ${result.issues.join("; ")}` }));
      });
    }
  }, [file, beforeFile, cache, failed, loader]);

  const derive = useCallback(
    (c: ChallengeState): AnswerView | null => {
      const f = neededFile(c, question, fileIndex, bundle.bundleId);
      if (f !== null && !cache[f] && failed[f] === undefined) return null; // still loading
      const shown = selectDisplayedAnswer(c, question ?? "", bundle.bundleId, fileIndex, (x) => cache[x]);
      return shown.kind === "precomputed" ? fromPrecomputed(shown.answer) : fromFindings(shown.findings);
    },
    [question, fileIndex, bundle.bundleId, cache, failed],
  );

  const displayed = useMemo(() => (hasAnswer ? derive(challenge) : null), [hasAnswer, derive, challenge]);

  const changeLines = useMemo(() => {
    if (!before || !hasAnswer) return null;
    const prev = derive(before);
    if (!prev || !displayed) return null;
    // Claims and verdict come from the live classifier (stable ids). LLM claim ids are per answer.
    const was = classifySafely(before.workingBundle);
    const now = classifySafely(challenge.workingBundle);
    return diffAnswers(
      { verdict: was.verdict, claims: [...was.claims], cannotEstablish: prev.cannotEstablish },
      { verdict: now.verdict, claims: [...now.claims], cannotEstablish: displayed.cannotEstablish },
    );
  }, [before, hasAnswer, derive, displayed, challenge.workingBundle]);

  // Keep the selected claim only while it exists in the displayed answer (10.4).
  const selectedClaimId = state.selectedClaimId;
  useEffect(() => {
    if (selectedClaimId === null || displayed === null) return;
    if (!displayed.claims.some((c) => c.id === selectedClaimId)) {
      setStored((s) => (s.selectedClaimId === selectedClaimId ? { ...s, selectedClaimId: null } : s));
    }
  }, [displayed, selectedClaimId]);

  const burn = useCallback((evidenceId: string) => {
    setStored((s) => {
      const next = burnState(s.challenge, evidenceId);
      if (next.burnedIds.length === s.challenge.burnedIds.length) return { ...s, challenge: next };
      return { ...s, challenge: next, before: s.challenge };
    });
  }, []);

  const restoreAll = useCallback(() => {
    setStored((s) => ({ ...s, challenge: restoreState(s.challenge), before: null }));
  }, []);

  // The burned set is kept when the question changes (10.5).
  const setQuestion = useCallback((q: string) => {
    setStored((s) => ({ ...s, question: q }));
  }, []);

  const ask = useCallback(() => {
    setStored((s) =>
      s.question === null ? s : { ...s, askedQuestion: s.question, askCount: s.askCount + 1 },
    );
  }, []);

  const toggle = useCallback((claimId: string) => {
    setStored((s) => ({ ...s, selectedClaimId: toggleClaim(s.selectedClaimId, claimId) }));
  }, []);

  const select = useCallback((claimId: string) => {
    setStored((s) => (s.selectedClaimId === claimId ? s : { ...s, selectedClaimId: claimId }));
  }, []);

  const failure = file !== null ? failed[file] : undefined;
  const notice = failure ? `${failure}. Showing rules-only findings.` : null;

  return {
    state,
    questions,
    displayed,
    loading: hasAnswer && displayed === null,
    notice,
    burn,
    restoreAll,
    setQuestion,
    askCount: state.askCount,
    ask,
    selectedClaimId,
    toggle,
    select,
    changeLines,
    hasBurned,
    burnedIds: challenge.burnedIds,
    lastIssue: challenge.lastIssue,
  };
}
