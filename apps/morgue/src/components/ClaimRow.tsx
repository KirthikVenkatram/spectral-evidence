import type { Claim } from "@spectral/schema";
import { LevelBadge } from "./LevelBadge.js";
import "./Parchment.css";

export interface ClaimRowProps {
  claim: Claim;
  selected?: boolean | undefined;
  onSelect?: ((id: string) => void) | undefined;
  onCitationActivate?: ((evidenceId: string) => void) | undefined;
  /** Cited IDs absent from this set render as "burned" with no link. Omitted means all present. */
  presentEvidenceIds?: ReadonlySet<string> | undefined;
}

/**
 * One claim. The claim body is a native button (click, Enter, Space; aria-pressed).
 * Citation chips are siblings of that button, not children, because buttons cannot nest.
 */
export function ClaimRow({ claim, selected = false, onSelect, onCitationActivate, presentEvidenceIds }: ClaimRowProps) {
  return (
    <li className={`claim-row${selected ? " claim-row--selected" : ""}`} data-claim-id={claim.id}>
      <button
        type="button"
        className="claim-row__body"
        aria-pressed={selected}
        onClick={() => onSelect?.(claim.id)}
      >
        <LevelBadge level={claim.level} />
        <span className="claim-row__text">{claim.text}</span>
      </button>
      <ul className="claim-row__citations" aria-label={`Citations for claim ${claim.id}`}>
        {claim.citations.map((c, i) => {
          const present = presentEvidenceIds ? presentEvidenceIds.has(c.evidenceId) : true;
          return (
            <li key={`${c.evidenceId}:${i}`}>
              {present ? (
                <button
                  type="button"
                  className="citation-chip"
                  onClick={() => onCitationActivate?.(c.evidenceId)}
                >
                  {c.evidenceId}
                </button>
              ) : (
                <span className="citation-chip citation-chip--burned">{c.evidenceId} burned</span>
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}
