import type { Ref } from "react";
import type { ChangeLine } from "../domain/changeSummary.js";
import "./ChangeSummary.css";

export const NO_CHANGE_TEXT = "No change: the remaining evidence supports the same answer";
export const LESS_CERTAIN_TEXT = "The spirits are less certain: the evidence that supported this answer is gone";

export interface ChangeSummaryProps {
  lines: ChangeLine[];
  /** Receives keyboard focus after a burn completes (Req 10.1). */
  headingRef?: Ref<HTMLHeadingElement>;
  /** IDs burned so far, shown as "E006 burned" tags. */
  burnedIds?: readonly string[];
}

/** True when the verdict changed to UNKNOWN (Req 10.7). */
export function loweredToUnknown(lines: ChangeLine[]): boolean {
  return lines.some((l) => l.kind === "verdict" && l.text.endsWith(" -> UNKNOWN"));
}

/**
 * The Result_Ribbon: what changed after the latest burn (Req 9.6 to 9.9, 7.10, 7.11).
 * Text only; no HTML injection.
 */
export function ChangeSummary({ lines, headingRef, burnedIds = [] }: ChangeSummaryProps) {
  return (
    <section className="change-summary" role="status" aria-labelledby="change-summary-heading" data-testid="change-summary">
      <div className="change-summary__top">
        <h2 id="change-summary-heading" tabIndex={-1} ref={headingRef} className="change-summary__heading">
          What changed
        </h2>
        {burnedIds.map((id) => (
          <span key={id} className="change-summary__tag">
            {id} burned
          </span>
        ))}
      </div>
      {lines.length === 0 ? (
        <p className="change-summary__text">{NO_CHANGE_TEXT}</p>
      ) : (
        <ul className="change-summary__list">
          {lines.map((l, i) => (
            <li key={`${l.kind}-${i}`} data-kind={l.kind}>
              {l.text}
            </li>
          ))}
        </ul>
      )}
      {loweredToUnknown(lines) ? (
        <p className="change-summary__uncertain">
          {LESS_CERTAIN_TEXT}
        </p>
      ) : null}
    </section>
  );
}
