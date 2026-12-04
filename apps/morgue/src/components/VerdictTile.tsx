import { classifySafely } from "../domain/liveVerdict.js";
import { verdictLabel } from "../domain/verdictLabel.js";
import type { EvidenceBundle } from "@spectral/schema";
import "./VerdictTile.css";

export interface VerdictTileProps {
  /** The Working_Bundle. The tile always shows the classifier verdict for it. */
  bundle: EvidenceBundle;
}

/**
 * The "RULES VERDICT" tile (Req 6.7-6.10). Verdict, level and evidence id all come from the
 * deterministic classifier (`classifySafely` + `verdictLabel`), never from an LLM claim (Req 18.1).
 */
export function VerdictTile({ bundle }: VerdictTileProps) {
  const findings = classifySafely(bundle);
  const line = verdictLabel(findings.verdict, findings.claims, bundle.trigger);
  return (
    <section className="verdict-tile" aria-label="Rules verdict" data-testid="verdict-tile">
      <span className="verdict-tile__label">Rules verdict</span>
      <span className="verdict-tile__word">{findings.verdict}</span>
      <span className="verdict-tile__line">{line}</span>
    </section>
  );
}
