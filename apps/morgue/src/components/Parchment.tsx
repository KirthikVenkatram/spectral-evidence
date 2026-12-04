import type { AnswerView } from "./answerView.js";
import { CannotSeeList } from "./CannotSeeList.js";
import { CertaintyMeter } from "./CertaintyMeter.js";
import { ClaimRow } from "./ClaimRow.js";
import { ProvenanceFooter } from "./ProvenanceFooter.js";
import "./Parchment.css";

export interface ParchmentProps {
  answer: AnswerView;
  selectedClaimId?: string | null | undefined;
  onSelectClaim?: ((id: string) => void) | undefined;
  onCitationActivate?: ((evidenceId: string) => void) | undefined;
  presentEvidenceIds?: ReadonlySet<string> | undefined;
  heading?: string | undefined;
  /** Whether Threads are shown. Drives the Threads_Toggle's aria-pressed (13.1). */
  threadsOn?: boolean | undefined;
  onToggleThreads?: (() => void) | undefined;
}

/** The visible label for an answer built from classifier Findings (10.2). */
export function RulesOnlyLabel() {
  return <span className="parchment__rules-only">Rules only</span>;
}

/** The Threads_Toggle: "Answer · a1" with a decorative thread icon (10.4, 13.1). */
function ThreadsToggle({
  claimId,
  on,
  onToggle,
}: {
  claimId: string;
  on: boolean;
  onToggle: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      className="threads-toggle hit"
      aria-pressed={on}
      onClick={() => onToggle?.()}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M3 18c4 0 5-12 9-12s5 12 9 12" />
        <circle cx="3" cy="18" r="1.6" fill="currentColor" />
        <circle cx="21" cy="18" r="1.6" fill="currentColor" />
      </svg>
      Answer · {claimId}
    </button>
  );
}

/** The answer column: answer card, supporting facts, can't-see card and provenance (8.1 to 8.13). */
export function Parchment({
  answer,
  selectedClaimId = null,
  onSelectClaim,
  onCitationActivate,
  presentEvidenceIds,
  heading = "The spirits answer",
  threadsOn = true,
  onToggleThreads,
}: ParchmentProps) {
  const [headline, ...others] = answer.claims;

  return (
    <section className="parchment" aria-labelledby="parchment-heading">
      <h2 id="parchment-heading" className="parchment__heading">
        <span className="parchment__title">{heading}</span>
        {answer.rulesOnly ? <RulesOnlyLabel /> : null}
      </h2>

      {answer.silent ? (
        <div className="answer-card">
          <div className="answer-card__inner paper">
            <p className="parchment__silent">THE SPIRITS ARE SILENT</p>
          </div>
        </div>
      ) : (
        <>
          {headline ? (
            <div className="answer-card">
              <ThreadsToggle claimId={headline.id} on={threadsOn} onToggle={onToggleThreads} />
              <ul className="answer-card__inner paper parchment__claims">
                <ClaimRow
                  variant="headline"
                  claim={headline}
                  selected={selectedClaimId === headline.id}
                  onSelect={onSelectClaim}
                  onCitationActivate={onCitationActivate}
                  presentEvidenceIds={presentEvidenceIds}
                >
                  <CertaintyMeter level={headline.level} />
                </ClaimRow>
              </ul>
            </div>
          ) : null}
          {others.length > 0 ? (
            <div className="supporting">
              <h3 className="supporting__title">Supporting facts</h3>
              <ul className="parchment__claims supporting__list">
                {others.map((claim) => (
                  <ClaimRow
                    key={claim.id}
                    claim={claim}
                    selected={selectedClaimId === claim.id}
                    onSelect={onSelectClaim}
                    onCitationActivate={onCitationActivate}
                    presentEvidenceIds={presentEvidenceIds}
                  />
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      <CannotSeeList items={answer.cannotEstablish} />
      {answer.provenance ? (
        <ProvenanceFooter provenance={answer.provenance} />
      ) : answer.rulesOnly ? (
        <ProvenanceFooter classifier />
      ) : null}
    </section>
  );
}
