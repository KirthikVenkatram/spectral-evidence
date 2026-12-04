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
}

/** The visible label for an answer built from classifier Findings (9.1). */
export function RulesOnlyLabel() {
  return <span className="parchment__rules-only">Rules only</span>;
}

/** The answer column: answer card, supporting facts, can't-see card and provenance (8.1 to 8.13). */
export function Parchment({
  answer,
  selectedClaimId = null,
  onSelectClaim,
  onCitationActivate,
  presentEvidenceIds,
  heading = "The spirits answer",
}: ParchmentProps) {
  const [headline, ...others] = answer.claims;

  return (
    <section className="parchment" aria-labelledby="parchment-heading">
      <h2 id="parchment-heading" className="parchment__heading">
        <span className="visually-hidden">{heading}</span>
        {answer.rulesOnly ? (
          <>
            {" "}
            <RulesOnlyLabel />
          </>
        ) : null}
      </h2>

      {answer.silent ? (
        <div className="answer-card">
          <div className="answer-card__inner">
            <p className="parchment__silent">THE SPIRITS ARE SILENT</p>
          </div>
        </div>
      ) : (
        <>
          {headline ? (
            <div className="answer-card">
              <ul className="answer-card__inner parchment__claims">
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
