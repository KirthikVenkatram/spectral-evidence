import type { AnswerView } from "./answerView.js";
import { CannotSeeList } from "./CannotSeeList.js";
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

/** The answer panel: claims, Cannot_See_List and Provenance_Footer (5.5 to 5.10, 5.12). */
export function Parchment({
  answer,
  selectedClaimId = null,
  onSelectClaim,
  onCitationActivate,
  presentEvidenceIds,
  heading = "The spirits answer",
}: ParchmentProps) {
  return (
    <section className="parchment" aria-labelledby="parchment-heading">
      <h2 id="parchment-heading" className="parchment__heading">
        {heading}
        {answer.rulesOnly ? <span className="parchment__rules-only"> rules only</span> : null}
      </h2>
      {answer.silent ? (
        <p className="parchment__silent">THE SPIRITS ARE SILENT</p>
      ) : (
        <ul className="parchment__claims">
          {answer.claims.map((claim) => (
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
      )}
      <CannotSeeList items={answer.cannotEstablish} />
      {answer.provenance ? <ProvenanceFooter provenance={answer.provenance} /> : null}
    </section>
  );
}
