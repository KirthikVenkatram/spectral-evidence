import { useEffect, useMemo, useRef } from "react";
import type { EvidenceBundle } from "@spectral/schema";
import { useMorgueData } from "../data/DataContext.js";
import { formatRoute } from "../domain/route.js";
import { verdictWord } from "../domain/spelling.js";
import { citedEvidenceFor } from "../domain/claimSelection.js";
import { useIncidentState } from "../hooks/useIncidentState.js";
import { ChangeSummary } from "./ChangeSummary.js";
import { EvidenceBoard, type EvidenceBoardHandle } from "./EvidenceBoard.js";
import { OuijaBoard } from "./OuijaBoard.js";
import { Parchment } from "./Parchment.js";

export interface IncidentPageProps {
  /** The validated bundle for the current `#/incident/<bundleId>` route. */
  bundle: EvidenceBundle;
}

export const NO_PRESET_TEXT = "No pre-computed question for this incident";
export const NEXT_ACTION_TEXT = "Burn another card, ask a different question, or Restore all";

export function IncidentPage({ bundle }: IncidentPageProps) {
  const { answerIndex, loader } = useMorgueData();
  const inc = useIncidentState(bundle, answerIndex, loader);
  const { state, questions, displayed, loading, notice, hasBurned, burnedIds, lastIssue } = inc;
  const { challenge, question } = state;
  const working = challenge.workingBundle;
  const boardRef = useRef<EvidenceBoardHandle>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const { changeLines } = inc;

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

  // Cited chips and highlights follow the Working_Bundle (burned evidence is absent).
  const presentIds = useMemo(() => new Set(working.evidence.map((e) => e.id)), [working.evidence]);
  const selectedClaim = useMemo(
    () => (displayed && inc.selectedClaimId ? (displayed.claims.find((c) => c.id === inc.selectedClaimId) ?? null) : null),
    [displayed, inc.selectedClaimId],
  );
  const highlighted = useMemo(() => citedEvidenceFor(selectedClaim, presentIds), [selectedClaim, presentIds]);

  const asked = inc.askCount > 0 || hasBurned;
  // A burn respells the board even before the first ask (Req 9.16).
  const boardAskCount = asked ? Math.max(inc.askCount, 1) : 0;
  const askIsPrimary = !asked;

  return (
    <section>
      <a href={formatRoute({ kind: "home" })}>Back to the morgue</a>
      <h1 tabIndex={-1}>{bundle.pod.name}</h1>
      <dl>
        <dt>Pod</dt>
        <dd>{bundle.pod.name}</dd>
        <dt>Namespace</dt>
        <dd>{bundle.namespace}</dd>
        <dt>Trigger</dt>
        <dd>{bundle.trigger}</dd>
        <dt>Cluster</dt>
        <dd>{bundle.cluster}</dd>
        <dt>Collected at</dt>
        <dd>
          <time dateTime={bundle.collectedAt}>{bundle.collectedAt}</time>
        </dd>
      </dl>

      {questions.length > 0 ? (
        <fieldset>
          <legend>Question the spirits</legend>
          {questions.map((q, i) => (
            <label key={q} style={{ display: "block" }}>
              <input
                type="radio"
                name={`question-${bundle.bundleId}`}
                value={q}
                checked={question === q}
                onChange={() => inc.setQuestion(q)}
                data-testid={`question-${i}`}
              />{" "}
              {q}
            </label>
          ))}
          <button
            type="button"
            onClick={inc.ask}
            disabled={loading || question === null}
            data-primary={askIsPrimary ? "true" : undefined}
          >
            Ask the spirits
          </button>
        </fieldset>
      ) : (
        <p>{NO_PRESET_TEXT}</p>
      )}

      <div className="challenge-controls">
        <button
          type="button"
          onClick={inc.restoreAll}
          disabled={!hasBurned}
          data-primary={asked && hasBurned ? "true" : undefined}
        >
          {hasBurned ? `Restore all (${burnedIds.length} burned)` : "Restore all"}
        </button>
        {asked ? <p data-testid="next-action">{NEXT_ACTION_TEXT}</p> : null}
      </div>
      {lastIssue ? <p role="alert">{lastIssue}</p> : null}

      {loading ? <p role="status">Summoning the answer…</p> : null}
      {notice ? <p role="alert">{notice}</p> : null}

      <OuijaBoard
        verdictWord={displayed ? verdictWord(displayed) : null}
        askCount={boardAskCount}
        silent={displayed?.silent ?? false}
      />

      {changeLines ? <ChangeSummary lines={changeLines} headingRef={summaryRef} /> : null}

      {displayed ? (
        <Parchment
          answer={displayed}
          selectedClaimId={selectedClaim ? selectedClaim.id : null}
          onSelectClaim={inc.toggle}
          onCitationActivate={(evidenceId) => boardRef.current?.focusCard(evidenceId)}
          presentEvidenceIds={presentIds}
        />
      ) : null}
      <EvidenceBoard
        ref={boardRef}
        bundle={working}
        original={bundle}
        highlightedCitations={highlighted}
        selectedClaimId={selectedClaim ? selectedClaim.id : null}
        onBurn={inc.burn}
      />
    </section>
  );
}
