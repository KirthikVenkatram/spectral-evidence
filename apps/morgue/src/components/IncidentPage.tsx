import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EvidenceBundle } from "@spectral/schema";
import { useMorgueData } from "../data/DataContext.js";
import { drawerSort } from "../domain/liveVerdict.js";
import { timelineEvents } from "../domain/timeline.js";
import { verdictWord } from "../domain/spelling.js";
import { verdictLabel } from "../domain/verdictLabel.js";
import { classifySafely } from "../domain/liveVerdict.js";
import { citedEvidenceFor } from "../domain/claimSelection.js";
import { citedIdSet } from "../domain/claimSource.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { useIncidentState } from "../hooks/useIncidentState.js";
import { ChangeSummary } from "./ChangeSummary.js";
import { EvidenceBoard, type EvidenceBoardHandle } from "./EvidenceBoard.js";
import { IncidentHeader } from "./IncidentHeader.js";
import { OuijaBoard } from "./OuijaBoard.js";
import { Parchment } from "./Parchment.js";
import { ProvenanceFooter } from "./ProvenanceFooter.js";
import { useLocalMode } from "../data/LocalModeContext.js";
import { NO_PRESET_TEXT, QuestionPicker, SUMMON_NAME } from "./QuestionPicker.js";
import { ThreadOverlay } from "./ThreadOverlay.js";
import { TimelineStrip } from "./TimelineStrip.js";
import "./IncidentPage.css";

export interface IncidentPageProps {
  /** The validated bundle for the current `#/incident/<bundleId>` route. */
  bundle: EvidenceBundle;
}

export { NO_PRESET_TEXT };
/** Threads first draw about when the load spelling ends (Req 16.7). */
export const THREAD_LOAD_DELAY_MS = 2900;
/** After "Restore all", Threads redraw this long later (Req 16.10). */
export const THREAD_RESTORE_DELAY_MS = 3000;
export const NEXT_ACTION_TEXT = "Burn another card, ask a different question, or Restore all";
export const ANSWER_HINT_TEXT = "The answer appears here in a moment.";

export function IncidentPage({ bundle }: IncidentPageProps) {
  const { answerIndex, loader, bundles } = useMorgueData();
  const local = useLocalMode();
  const inc = useIncidentState(bundle, answerIndex, loader);
  const { state, questions, displayed, loading, notice, hasBurned, burnedIds, lastIssue } = inc;
  const { challenge, question } = state;
  const working = challenge.workingBundle;
  const boardRef = useRef<EvidenceBoardHandle>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const { changeLines } = inc;

  // Open answered: ask the first question once per loaded bundle, the same path as "Summon the answer".
  const autoAsked = useRef<EvidenceBundle | null>(null);
  const { ask: askQuestion } = inc;
  useEffect(() => {
    if (autoAsked.current === bundle) return;
    autoAsked.current = bundle;
    askQuestion();
  }, [bundle, askQuestion]);

  // Move focus to the Change_Summary heading once per burn, when its lines are ready
  // (changeLines is null while a precomputed variant loads) (Req 10.1).
  const focusedBurnKey = useRef<string | null>(null);
  const burnKey = burnedIds.join(",");
  useEffect(() => {
    if (!hasBurned) {
      focusedBurnKey.current = null;
      return;
    }
    if (changeLines === null || focusedBurnKey.current === burnKey) return;
    focusedBurnKey.current = burnKey;
    summaryRef.current?.focus();
  }, [hasBurned, changeLines, burnKey]);

  // After "Restore all" (header button or in-panel link), focus the first evidence card (Req 12.8).
  const restorePending = useRef(false);
  const { restoreAll: restoreAllState } = inc;
  const restoreAll = useCallback(() => {
    restorePending.current = true;
    restoreAllState();
  }, [restoreAllState]);
  useEffect(() => {
    if (!restorePending.current || hasBurned) return;
    restorePending.current = false;
    boardRef.current?.focusFirstCard();
  }, [hasBurned, working]);

  // Cited chips and highlights follow the Working_Bundle (burned evidence is absent).
  const presentIds = useMemo(() => new Set(working.evidence.map((e) => e.id)), [working.evidence]);
  // Each newly shown answer starts with its first claim selected, so Threads draw without a click.
  // A later deselect is respected: this runs once per displayed answer.
  // A selection that survives into the new answer is kept (10.4).
  // A default selection does not scroll the board; a user's selection does (7.4).
  const defaultedFor = useRef<string | null>(null);
  const [userSelected, setUserSelected] = useState(false);
  const { selectedClaimId: currentClaimId, select: selectClaim, toggle: toggleClaim } = inc;
  const onSelectClaim = useCallback(
    (id: string) => {
      setUserSelected(true);
      toggleClaim(id);
    },
    [toggleClaim],
  );
  const answerKey = displayed
    ? [question ?? "", burnedIds.join(","), displayed.verdict, displayed.claims.map((c) => c.id).join(",")].join("|")
    : null;
  useEffect(() => {
    if (!displayed || displayed.silent || answerKey === null || defaultedFor.current === answerKey) return;
    defaultedFor.current = answerKey;
    const first = displayed.claims[0];
    if (first && !displayed.claims.some((c) => c.id === currentClaimId)) {
      setUserSelected(false);
      selectClaim(first.id);
    }
  }, [displayed, answerKey, currentClaimId, selectClaim]);
  const selectedClaim = useMemo(
    () => (displayed && inc.selectedClaimId ? (displayed.claims.find((c) => c.id === inc.selectedClaimId) ?? null) : null),
    [displayed, inc.selectedClaimId],
  );
  const highlighted = useMemo(() => citedEvidenceFor(selectedClaim, presentIds), [selectedClaim, presentIds]);
  // Evidence cited by any displayed claim is a card. Everything else is a compact row.
  const citedIds = useMemo(() => citedIdSet(displayed?.claims ?? []), [displayed]);

  const caseNumber = useMemo(() => {
    const sorted = [...bundles].sort(drawerSort);
    const at = sorted.findIndex((b) => b.bundleId === bundle.bundleId);
    return at >= 0 ? at + 1 : 1;
  }, [bundles, bundle.bundleId]);
  // Events come from the loaded bundle, so a burned event stays visible as "burned" (Req 4.5).
  const timeline = useMemo(() => timelineEvents(bundle), [bundle]);

  // Threads and the cited glow are on by default; the Threads_Toggle flips them (13.2).
  const [threadsOn, setThreadsOn] = useState(true);
  const toggleThreads = useCallback(() => setThreadsOn((on) => !on), []);

  // Threads wait for the load spelling, hide during a burn, and return 3s after "Restore all" (16.7, 16.9, 16.10).
  const reducedMotion = useReducedMotion();
  const mountedAt = useRef(Date.now());
  const [loadPhase, setLoadPhase] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setLoadPhase(false), THREAD_LOAD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const [burning, setBurning] = useState(false);
  const [restoreHold, setRestoreHold] = useState(false);
  const hadBurned = useRef(hasBurned);
  useEffect(() => {
    const restored = hadBurned.current && !hasBurned;
    hadBurned.current = hasBurned;
    if (!restored || reducedMotion) return;
    setRestoreHold(true);
    const timer = window.setTimeout(() => setRestoreHold(false), THREAD_RESTORE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hasBurned, reducedMotion]);
  const [boardSpelling, setBoardSpelling] = useState(false);
  const asked = inc.askCount > 0 || hasBurned;
  // A burn respells the board even before the first ask (Req 9.16).
  const boardAskCount = asked ? Math.max(inc.askCount, 1) : 0;
  // The line under the verdict is the VerdictTile's line: classifier output for the Working_Bundle,
  // never the AI claim's level or citations (Req 6.10, 18.1, 18.11).
  const summary = useMemo(() => {
    if (!displayed || displayed.silent) return undefined;
    const findings = classifySafely(working);
    return verdictLabel(findings.verdict, findings.claims, working.trigger);
  }, [displayed, working]);
  const focusCard = (evidenceId: string) => boardRef.current?.focusCard(evidenceId);

  return (
    <section className="incident">
      <IncidentHeader
        bundle={bundle}
        working={working}
        caseNumber={caseNumber}
        burnedCount={burnedIds.length}
        onRestoreAll={restoreAll}
        timeline={<TimelineStrip events={timeline} presentEvidenceIds={presentIds} onActivate={focusCard} />}
      />

      <div className="incident__columns" data-threads={threadsOn ? "on" : "off"}>
        <section className="dial-col panel" aria-label="Spirit dial">
          <QuestionPicker bundleId={bundle.bundleId} questions={questions} selected={question} onSelect={inc.setQuestion} />
          {questions.length > 0 ? (
            <button
              type="button"
              className="btn btn--primary summon"
              onClick={inc.ask}
              disabled={loading || question === null || boardSpelling}
              aria-busy={boardSpelling}
            >
              <svg aria-hidden="true" width="16" height="20" viewBox="0 0 16 20" fill="none">
                <path d="M8 1c1.5 2 3 3.4 3 5.2A3 3 0 0 1 5 6.2C5 4.6 6.5 3 8 1z" fill="currentColor" />
                <rect x="4.5" y="9" width="7" height="10" rx="1" fill="currentColor" />
              </svg>
              {SUMMON_NAME}
            </button>
          ) : null}
          <OuijaBoard
            verdictWord={displayed ? verdictWord(displayed) : null}
            askCount={boardAskCount}
            silent={displayed?.silent ?? false}
            summary={summary}
            onSpellingChange={setBoardSpelling}
          />

          {loading ? (
            <p role="status" className="dial-col__message">
              Summoning the answer…
            </p>
          ) : null}
          {notice ? (
            <p role="alert" className="dial-col__message">
              {notice}
            </p>
          ) : null}
          {lastIssue ? (
            <p role="alert" className="dial-col__message">
              {lastIssue}
            </p>
          ) : null}

          {changeLines ? (
            <ChangeSummary
              lines={changeLines}
              headingRef={summaryRef}
              burnedIds={burnedIds}
              {...(displayed ? { verdict: displayed.verdict } : {})}
              onRestoreAll={restoreAll}
            />
          ) : null}
        </section>

        <div className="answer-col panel">
          {displayed ? (
            <Parchment
              answer={displayed}
              selectedClaimId={selectedClaim ? selectedClaim.id : null}
              onSelectClaim={onSelectClaim}
              onCitationActivate={focusCard}
              presentEvidenceIds={presentIds}
              threadsOn={threadsOn}
              onToggleThreads={toggleThreads}
            />
          ) : (
            <>
              <p className="answer-col__hint">{ANSWER_HINT_TEXT}</p>
              {/* A local bundle says from the first render that nothing but rules can answer. */}
              {local ? <ProvenanceFooter classifier /> : null}
            </>
          )}
        </div>
        <EvidenceBoard
          ref={boardRef}
          bundle={working}
          original={bundle}
          citedIds={citedIds}
          {...(displayed ? { claims: displayed.claims } : {})}
          highlightedCitations={highlighted}
          selectedClaimId={selectedClaim ? selectedClaim.id : null}
          onBurn={inc.burn}
          onBurnPhase={setBurning}
          scrollOnSelect={userSelected}
        />
        {threadsOn ? (
          <ThreadOverlay
            claimId={selectedClaim ? selectedClaim.id : null}
            evidenceIds={Array.from(highlighted.keys())}
            hidden={burning || restoreHold}
            delayMs={loadPhase ? Math.max(0, THREAD_LOAD_DELAY_MS - (Date.now() - mountedAt.current)) : 0}
          />
        ) : null}
      </div>
    </section>
  );
}
