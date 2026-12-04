import type { TimelineEvent, TimelineKind } from "../domain/timeline.js";
import { formatHms } from "../domain/time.js";
import "./TimelineStrip.css";

export const NO_TIMELINE_TEXT = "No timeline events recorded";

export interface TimelineStripProps {
  events: readonly TimelineEvent[];
  /** IDs of evidence still in the Working_Bundle. Events for other IDs show "burned". */
  presentEvidenceIds: ReadonlySet<string>;
  /** Called with the evidence ID, like a Citation_Chip (Req 4.4). */
  onActivate?: (evidenceId: string) => void;
}

const COLOURS: Record<TimelineKind, string> = {
  rollout: "#a78bfa",
  restart: "#fbbf24",
  termination: "#fb7185",
  deletion: "#6b7385",
};

/** Key events with glowing dots, each linked to its evidence (Req 4). */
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
      {events.map((e) => {
        const present = presentEvidenceIds.has(e.evidenceId);
        const colour = COLOURS[e.kind];
        return (
          <li key={`${e.evidenceId}:${e.kind}`} className="timeline__item" data-kind={e.kind}>
            <span
              className="timeline__dot"
              aria-hidden="true"
              style={{ background: colour, boxShadow: `0 0 12px ${colour}` }}
            />
            {present ? (
              <button type="button" className="timeline__body timeline__link hit" onClick={() => onActivate?.(e.evidenceId)}>
                <span className="timeline__meta">
                  {formatHms(e.at)} · {e.evidenceId}
                </span>
                <span className="timeline__text">{e.text}</span>
              </button>
            ) : (
              <span className="timeline__body">
                <span className="timeline__meta">
                  {formatHms(e.at)} · {e.evidenceId} burned
                </span>
                <span className="timeline__text">{e.text}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
