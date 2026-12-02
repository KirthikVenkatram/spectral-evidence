import type { Provenance } from "@spectral/schema";
import "./Parchment.css";

export interface ProvenanceFooterProps {
  provenance: Provenance;
}

/** 5.9: model, provider host, timestamp and the fixed validation text. */
export function ProvenanceFooter({ provenance }: ProvenanceFooterProps) {
  return (
    <footer className="provenance">
      <dl className="provenance__list">
        <div>
          <dt>Model</dt>
          <dd>{provenance.model}</dd>
        </div>
        <div>
          <dt>Provider</dt>
          <dd>{provenance.providerHost}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>
            <time dateTime={provenance.timestamp}>{provenance.timestamp}</time>
          </dd>
        </div>
      </dl>
      <p className="provenance__note">pre-computed and validated</p>
    </footer>
  );
}
