import { fitFontSize } from "../domain/dialFont.js";
import { classifySafely } from "../domain/liveVerdict.js";
import { verdictLabel } from "../domain/verdictLabel.js";
import type { EvidenceBundle } from "@spectral/schema";
import "./VerdictTile.css";

/** The tile is 300px wide with 22px side padding, so the word has 256px. */
export const TILE_WORD_USABLE_PX = 256;
export const TILE_WORD_MAX_PX = 50;
export const TILE_WORD_MIN_PX = 14;

/** Font size in px so any verdict word fits the tile on one line (reuses the dial's fit rule). */
export function tileWordSize(word: string): number {
  return fitFontSize(word, TILE_WORD_USABLE_PX, TILE_WORD_MAX_PX, TILE_WORD_MIN_PX);
}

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
      <span
        className="verdict-tile__word"
        style={{ fontSize: `${tileWordSize(findings.verdict)}px`, whiteSpace: "nowrap" }}
      >
        {findings.verdict}
      </span>
      <span className="verdict-tile__line">{line}</span>
    </section>
  );
}
