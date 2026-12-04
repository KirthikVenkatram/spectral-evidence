import type { TimelineEvent } from "../domain/timeline.js";
import { formatHms } from "../domain/time.js";
import "./TimelineStrip.css";

export const NO_TIMELINE_TEXT = "No timeline events recorded";

/** The strip shows at most this many events (Req 6.11). */
export const MAX_TIMELINE_EVENTS = 4;

export interface TimelineStripProps {
  events: readonly TimelineEvent[];
  /** IDs of evidence still in the Working_Bundle. Events for other IDs show "burned". */
  presentEvidenceIds: ReadonlySet<string>;
  /** Called with the evidence ID, like a Citation_Chip (Req 4.4). */
  onActivate?: (evidenceId: string) => void;
}

/** Up to four key events, each linked to its evidence. Burned events are struck and tagged (Req 6.11-6.13). */
export function TimelineStrip({ events, presentEvidenceIds, onActivate }: TimelineStripProps) {
  if (events.length === 0) {
    return (
      <p className="timeline timeline--empty" data-testid="timeline-empty">
        {NO_TIMELINE_TEXT}
      </p>
    );
  }
  return (
    <ol aria-label="Timeline" className="timeline" data-testid="timeline">
      {events.slice(0, MAX_TIMELINE_EVENTS).map((e) => {
        const present = presentEvidenceIds.has(e.evidenceId);
        const meta = (
          <span className="timeline__meta">
            <span className="timeline__dot" aria-hidden="true" />
            {formatHms(e.at)} · {e.evidenceId}
            {present ? null : <span className="timeline__tag">burned</span>}
          </span>
        );
        return (
          <li
            key={`${e.evidenceId}:${e.kind}`}
            className={present ? "timeline__item" : "timeline__item timeline__item--burned"}
            data-kind={e.kind}
          >
            {present ? (
              <button type="button" className="timeline__body timeline__link hit" onClick={() => onActivate?.(e.evidenceId)}>
                {meta}
                <span className="timeline__text">{e.text}</span>
              </button>
            ) : (
              <span className="timeline__body">
                {meta}
                <span className="timeline__text">{e.text}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
