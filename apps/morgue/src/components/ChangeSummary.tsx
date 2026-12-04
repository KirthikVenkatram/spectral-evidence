import type { Ref } from "react";
import { burnedWording } from "../domain/burnedWording.js";
import type { ChangeLine } from "../domain/changeSummary.js";
import "./ChangeSummary.css";

export const NO_CHANGE_TEXT = "No change: the remaining evidence supports the same answer";
export const LESS_CERTAIN_TEXT = "The spirits are less certain: the evidence that supported this answer is gone";
export const NEXT_ACTION_LEAD = "Burn another card, ask a different question, or ";
export const RESTORE_ALL_LABEL = "Restore all";

export interface ChangeSummaryProps {
  lines: ChangeLine[];
  /** Receives keyboard focus after a burn completes (Req 10.1). */
  headingRef?: Ref<HTMLHeadingElement>;
  /** IDs burned so far, shown as "E006 burned" tags. */
  burnedIds?: readonly string[];
  /** Current verdict. When the verdict did not change it is shown as "verdict: A (unchanged)". */
  verdict?: string;
  /** Activated by the "Restore all" link. */
  onRestoreAll?: () => void;
}

/** True when the verdict changed to UNKNOWN (Req 10.7). */
export function loweredToUnknown(lines: ChangeLine[]): boolean {
  return lines.some((l) => l.kind === "verdict" && l.text.endsWith(" -> UNKNOWN"));
}

const ROW = /^(.+?): (.+) -> (.+)$/;

function Row({ line }: { line: ChangeLine }) {
  const text = burnedWording(line.text);
  const m = line.kind === "cannotEstablish" ? null : ROW.exec(text);
  if (!m) return <li data-kind={line.kind} className="change-summary__row">{text}</li>;
  const [, key, from, to] = m;
  return (
    <li data-kind={line.kind} className="change-summary__row">
      <span className="change-summary__key">{`${key}: `}</span>
      <span className="change-summary__from">{from}</span>
      <span aria-hidden="true" className="change-summary__arrow">{" → "}</span>
      <span className="change-summary__to">{to}</span>
    </li>
  );
}

/**
 * The Result_Ribbon: what changed after the latest burn (Req 12.4, 12.9 to 12.11).
 * Text only; no HTML injection. The rows come from the classifier-finding diff,
 * never from LLM claim ids (Req 12.10).
 */
export function ChangeSummary({ lines, headingRef, burnedIds = [], verdict, onRestoreAll }: ChangeSummaryProps) {
  const verdictChanged = lines.some((l) => l.kind === "verdict");
  const showUnchanged = !verdictChanged && verdict !== undefined;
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
      {lines.length === 0 ? <p className="change-summary__text">{NO_CHANGE_TEXT}</p> : null}
      {lines.length > 0 || showUnchanged ? (
        <ul className="change-summary__list">
          {lines.map((l, i) => (
            <Row key={`${l.kind}-${i}`} line={l} />
          ))}
          {showUnchanged ? (
            <li data-kind="verdict" className="change-summary__row">
              {`verdict: ${verdict} (unchanged)`}
            </li>
          ) : null}
        </ul>
      ) : null}
      {loweredToUnknown(lines) ? <p className="change-summary__uncertain">{LESS_CERTAIN_TEXT}</p> : null}
      <p className="change-summary__next" data-testid="change-summary-next">
        {NEXT_ACTION_LEAD}
        <a
          href="#restore-all"
          className="change-summary__restore hit"
          onClick={(e) => {
            e.preventDefault();
            onRestoreAll?.();
          }}
        >
          {RESTORE_ALL_LABEL}
        </a>
      </p>
    </section>
  );
}
