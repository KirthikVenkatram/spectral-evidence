import type { Provenance } from "@spectral/schema";
import "./Parchment.css";

export interface ProvenanceFooterProps {
  provenance?: Provenance | undefined;
  /** True for a classifier-built answer: no model, nothing pre-computed. */
  classifier?: boolean | undefined;
}

export const CLASSIFIER_PROVENANCE_TEXT = "Built by the classifier from the captured evidence, no model";

/** Pre-computed: checks, model, provider host, timestamp. Classifier: one line, no model (8.10, 8.11). */
export function ProvenanceFooter({ provenance, classifier = false }: ProvenanceFooterProps) {
  if (!provenance) {
    if (!classifier) return null;
    return (
      <footer className="provenance">
        <ul className="provenance__list">
          <li className="provenance__chip">{CLASSIFIER_PROVENANCE_TEXT}</li>
        </ul>
      </footer>
    );
  }
  return (
    <footer className="provenance">
      <ul className="provenance__list">
        <li className="provenance__chip provenance__chip--ok">✓ quotes verified verbatim</li>
        <li className="provenance__chip provenance__chip--ok">✓ certainty capped by rules</li>
        <li className="provenance__chip">
          <span className="provenance__key">Model</span> <span>{provenance.model}</span>
        </li>
        <li className="provenance__chip">pre-computed and validated</li>
        <li className="provenance__chip">
          <span className="provenance__key">Provider</span> <span>{provenance.providerHost}</span>
        </li>
        <li className="provenance__chip">
          <span className="provenance__key">Time</span> <time dateTime={provenance.timestamp}>{provenance.timestamp}</time>
        </li>
      </ul>
    </footer>
  );
}
