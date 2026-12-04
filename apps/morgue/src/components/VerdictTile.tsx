import { classifySafely } from "../domain/liveVerdict.js";
import { verdictLine } from "../domain/verdictClaim.js";
import type { EvidenceBundle } from "@spectral/schema";
import "./IncidentHeader.css";

export interface VerdictTileProps {
  /** The Working_Bundle. The tile always shows the classifier verdict for it. */
  bundle: EvidenceBundle;
}

/**
 * The tile at the right of the title (Req 3.6). It shows the deterministic classifier verdict
 * for the Working_Bundle, with the level and first citation of the classifier claim that produced the verdict.
 * It does not depend on the displayed answer, and never says "rules only" (Req 9.4).
 */
export function VerdictTile({ bundle }: VerdictTileProps) {
  const findings = classifySafely(bundle);
  const line = verdictLine(findings.verdict, findings.claims);
  return (
    <div className="verdict-tile" data-testid="verdict-tile">
      <div className="verdict-tile__text">
        Rules verdict
        <br />
        <span className="verdict-tile__line">{line}</span>
      </div>
      <div className="verdict-tile__word">{findings.verdict}</div>
    </div>
  );
}
