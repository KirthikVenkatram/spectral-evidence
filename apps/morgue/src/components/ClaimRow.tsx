import type { Claim } from "@spectral/schema";
import type { ReactNode } from "react";
import { chipQuote } from "../domain/chipQuote.js";
import { LevelBadge } from "./LevelBadge.js";
import "./Parchment.css";
import "./ClaimRow.css";

export interface ClaimRowProps {
  claim: Claim;
  selected?: boolean | undefined;
  onSelect?: ((id: string) => void) | undefined;
  onCitationActivate?: ((evidenceId: string) => void) | undefined;
  /** Cited IDs absent from this set render as "burned" with no link. Omitted means all present. */
  presentEvidenceIds?: ReadonlySet<string> | undefined;
  /** "headline" is the answer card claim (quotes on chips); "supporting" is a row (IDs only). */
  variant?: "headline" | "supporting" | undefined;
  /** Headline only: rendered between the claim and its chips (the Certainty_Meter). */
  children?: ReactNode;
}

/** Headline chips carry quotes, so each is kept. Supporting chips show IDs only, once per evidence ID. */
function shownCitations(claim: Claim, withQuote: boolean): Claim["citations"] {
  if (withQuote) return claim.citations;
  const seen = new Set<string>();
  return claim.citations.filter((c) => (seen.has(c.evidenceId) ? false : (seen.add(c.evidenceId), true)));
}

function Citations({
  claim,
  withQuote,
  selected,
  onSelect,
  onCitationActivate,
  presentEvidenceIds,
}: Pick<ClaimRowProps, "claim" | "selected" | "onSelect" | "onCitationActivate" | "presentEvidenceIds"> & {
  withQuote: boolean;
}) {
  return (
    <ul
      className={`claim-row__citations${withQuote ? "" : " claim-row__citations--ids"}`}
      aria-label={`Citations for claim ${claim.id}`}
    >
      {shownCitations(claim, withQuote).map((c, i) => {
        const present = presentEvidenceIds ? presentEvidenceIds.has(c.evidenceId) : true;
        return (
          <li key={`${c.evidenceId}:${i}`}>
            {present ? (
              <button
                type="button"
                className={`citation-chip hit${withQuote ? "" : " citation-chip--id"}`}
                onClick={() => {
                  // A chip selects its claim (13.3). It never clears a selection.
                  if (!selected) onSelect?.(claim.id);
                  onCitationActivate?.(c.evidenceId);
                }}
              >
                <span className="citation-chip__id">{c.evidenceId}</span>
                {withQuote ? <span className="citation-chip__quote">{chipQuote(c.quote)}</span> : null}
              </button>
            ) : (
              <span className="citation-chip citation-chip--burned">{c.evidenceId} burned</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * One claim. The claim body is a native button (click, Enter, Space; aria-pressed).
 * Citation chips are siblings of that button, not children, because buttons cannot nest.
 *
 * The headline variant returns three list items (claim, extra slot, chips) so that the meter's
 * level names never sit inside the claim's own list item.
 */
export function ClaimRow({
  claim,
  selected = false,
  onSelect,
  onCitationActivate,
  presentEvidenceIds,
  variant = "supporting",
  children,
}: ClaimRowProps) {
  const cls = `claim-row claim-row--${variant} claim-row--${claim.level}${selected ? " claim-row--selected" : ""}`;
  const citations = (
    <Citations
      claim={claim}
      withQuote={variant === "headline"}
      selected={selected}
      onSelect={onSelect}
      onCitationActivate={onCitationActivate}
      presentEvidenceIds={presentEvidenceIds}
    />
  );

  if (variant === "headline") {
    return (
      <>
        <li className={cls} data-claim-id={claim.id}>
          <div className="claim-row__head">
            <span className="claim-row__label">Answer · {claim.id}</span>
            <LevelBadge level={claim.level} />
          </div>
          <button
            type="button"
            className="claim-row__body hit"
            aria-pressed={selected}
            onClick={() => onSelect?.(claim.id)}
          >
            <span className="claim-row__text">{claim.text}</span>
          </button>
        </li>
        {children ? <li className="claim-row__extra">{children}</li> : null}
        <li className="claim-row__chips">{citations}</li>
      </>
    );
  }

  return (
    <li className={cls} data-claim-id={claim.id}>
      <button
        type="button"
        className="claim-row__body hit"
        aria-pressed={selected}
        onClick={() => onSelect?.(claim.id)}
      >
        <LevelBadge level={claim.level} />
        <span className="claim-row__text">{claim.text}</span>
      </button>
      {citations}
    </li>
  );
}
