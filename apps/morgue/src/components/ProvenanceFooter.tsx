import type { Provenance } from "@spectral/schema";
import "./ProvenanceFooter.css";

export interface ProvenanceFooterProps {
  provenance?: Provenance | undefined;
  /** True for a classifier-built answer (Rules_Only_State): no model, nothing pre-computed. */
  classifier?: boolean | undefined;
}

export const CLASSIFIER_PROVENANCE_TEXT = "no AI answer for this burn state";

/**
 * Pre-computed: "quotes verified verbatim · certainty capped by rules · model <model> · pre-computed" (10.10).
 * Rules_Only_State: one line, no model (10.11, 11.1). No answer text is synthesised here (11.3).
 */
export function ProvenanceFooter({ provenance, classifier = false }: ProvenanceFooterProps) {
  if (!provenance) {
    if (!classifier) return null;
    return (
      <footer className="provenance-footer">
        <p className="provenance-footer__line">{CLASSIFIER_PROVENANCE_TEXT}</p>
      </footer>
    );
  }
  return (
    <footer className="provenance-footer">
      <p className="provenance-footer__line">
        <span>quotes verified verbatim</span>
        <span aria-hidden="true"> · </span>
        <span>certainty capped by rules</span>
        <span aria-hidden="true"> · </span>
        <span>
          model <span className="provenance-footer__model">{provenance.model}</span>
        </span>
        <span aria-hidden="true"> · </span>
        <span>pre-computed</span>
      </p>
    </footer>
  );
}
