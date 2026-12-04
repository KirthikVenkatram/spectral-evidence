import { useId, useState } from "react";
import type { EvidenceItem } from "@spectral/schema";
import { evidenceSummary, kindLabel } from "../domain/evidenceSummary.js";
import { excerptFor } from "../domain/excerpt.js";
import { splitByQuote, type ContentSegment } from "../domain/quoteMark.js";
import "./EvidenceBoard.css";
import "./EvidenceCard.css";

/** Number of characters shown while a card is collapsed. */
export const PREVIEW_CHARS = 400;

/**
 * Splits `content` into segments, marking the first exact occurrence of each quote
 * (Req 7.3, 7.10). Overlapping marks are merged. Text is never altered.
 */
export function markSegments(content: string, quotes: readonly string[]): ContentSegment[] {
  const ranges: Array<[number, number]> = [];
  for (const quote of quotes) {
    const parts = splitByQuote(content, quote);
    let offset = 0;
    for (const part of parts) {
      if (part.marked) ranges.push([offset, offset + part.text.length]);
      offset += part.text.length;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  const out: ContentSegment[] = [];
  let pos = 0;
  for (const [s, e] of merged) {
    if (s > pos) out.push({ text: content.slice(pos, s), marked: false });
    out.push({ text: content.slice(s, e), marked: true });
    pos = e;
  }
  if (pos < content.length) out.push({ text: content.slice(pos), marked: false });
  return out;
}

/** True when some cited quote occurs only beyond the collapsed preview (Req 7.7). */
export function quoteOutsidePreview(content: string, quotes: readonly string[]): boolean {
  return quotes.some((q) => {
    if (q === "") return false;
    const i = content.indexOf(q);
    return i >= 0 && i + q.length > PREVIEW_CHARS;
  });
}

export interface EvidenceCardProps {
  item: EvidenceItem;
  /** Quotes cited from this card by the selected claim; undefined when not highlighted. */
  quotes?: readonly string[] | undefined;
  selectedClaimId?: string | null;
  onBurn?: ((id: string) => void) | undefined;
  /** "card" (default) is the full card for cited evidence. "row" is the compact form. */
  variant?: "card" | "row";
  /** IDs of the displayed claims that cite this item. Shown as "cited · a1 a2". */
  citedBy?: readonly string[] | undefined;
  /** Quotes any displayed claim cites from this item. The card shows an excerpt around them. */
  citedQuotes?: readonly string[] | undefined;
}

function Flame() {
  return (
    <svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-3-1-5 0-8z" />
    </svg>
  );
}

/** Evidence_Card (Req 6.5 to 6.8, 7.2, 7.3, 7.7, 7.9, 7.11). Content is rendered as text nodes and <mark> only. */
export function EvidenceCard({ item, quotes, selectedClaimId, onBurn, variant = "card", citedBy, citedQuotes }: EvidenceCardProps) {
  const highlighted = quotes !== undefined;
  const cited = quotes ?? [];
  const [manual, setManual] = useState(false);
  // Reset the manual expansion when the cited quotes need to be visible (derived state pattern).
  const allQuotes = [...(citedQuotes ?? []), ...cited];
  // An excerpt that would show every line is no excerpt: fall back to the preview and auto-expand.
  const focused = variant === "card" && allQuotes.length > 0 ? excerptFor(item.content, allQuotes) : null;
  const excerpt = focused?.trimmed ? focused : null;
  // With an excerpt the quote is always visible, so nothing needs to expand on its own.
  const needsExpand = excerpt === null && highlighted && quoteOutsidePreview(item.content, cited);
  const quoteKey = needsExpand ? `${selectedClaimId ?? ""}|${cited.join("\u0000")}` : "";
  const [seenKey, setSeenKey] = useState("");
  if (quoteKey !== seenKey) {
    setSeenKey(quoteKey);
    if (needsExpand) setManual(true);
  }
  const expanded = manual;
  const truncatable = excerpt !== null || item.content.length > PREVIEW_CHARS;
  const showExcerpt = excerpt !== null && !expanded;
  const shown = showExcerpt
    ? excerpt.text
    : expanded || item.content.length <= PREVIEW_CHARS
      ? item.content
      : item.content.slice(0, PREVIEW_CHARS);
  // <mark> follows the selected claim (7.2, 7.6). Other cited quotes get a softer tint.
  const segments = markSegments(shown, cited);
  const headingId = `evidence-heading-${item.id}`;
  const contentId = useId();

  if (variant === "row") {
    return (
      <div
        className="evidence-row"
        id={`evidence-${item.id}`}
        data-evidence-id={item.id}
        data-expanded={expanded ? "true" : undefined}
        tabIndex={-1}
        aria-labelledby={headingId}
      >
        <div className="evidence-row__line">
          <button
            type="button"
            className="evidence-row__toggle hit"
            aria-expanded={expanded}
            aria-controls={contentId}
            onClick={() => setManual(!manual)}
          >
            <span id={headingId} className="evidence-row__id">
              {item.id}
            </span>
            <span className="evidence-row__summary">{evidenceSummary(item)}</span>
            <span className="evidence-row__kind">{kindLabel(item.kind)}</span>
          </button>
          {onBurn ? (
            <button
              type="button"
              className="evidence-row__burn hit"
              aria-label={`Burn evidence ${item.id}`}
              onClick={() => onBurn(item.id)}
            >
              Burn
            </button>
          ) : null}
        </div>
        <pre id={contentId} className="evidence-card-content evidence-row__content" hidden={!expanded}>
          {expanded ? item.content : null}
        </pre>
      </div>
    );
  }

  const citedText = citedBy && citedBy.length > 0 ? `cited · ${citedBy.join(" ")}` : highlighted ? "cited" : null;
  return (
    <article
      className="evidence-card paper"
      id={`evidence-${item.id}`}
      data-evidence-id={item.id}
      data-highlighted={highlighted ? "true" : undefined}
      data-cited={citedBy && citedBy.length > 0 ? "true" : undefined}
      tabIndex={-1}
      aria-labelledby={headingId}
    >
      <span className="evidence-card-pin" aria-hidden="true" />
      <header className="evidence-card-header">
        <h3 id={headingId} className="evidence-card-id">
          {item.id}
          {highlighted && selectedClaimId ? (
            <span className="visually-hidden"> cited by claim {selectedClaimId}</span>
          ) : null}
        </h3>
        <span className="evidence-card-kind">{kindLabel(item.kind)}</span>
        <time className="evidence-card-time visually-hidden" dateTime={item.capturedAt}>
          {item.capturedAt}
        </time>
        {citedText ? <span className="evidence-card-badge">{citedText}</span> : null}
      </header>
      <pre
        className="evidence-card-content"
        data-truncated={!expanded && truncatable ? "true" : undefined}
        data-excerpt={showExcerpt ? "true" : undefined}
      >
        {segments.map((seg, i) =>
          seg.marked ? (
            <mark key={i} className="quote-mark">
              {seg.text}
            </mark>
          ) : (
            markSegments(seg.text, citedQuotes ?? []).map((part, j) =>
              part.marked ? (
                <span key={`${i}-${j}`} className="quote-cited">
                  {part.text}
                </span>
              ) : (
                part.text
              ),
            )
          ),
        )}
      </pre>
      <div className="evidence-card-actions">
        {truncatable ? (
          <button
            type="button"
            className="evidence-card-toggle hit"
            aria-expanded={expanded}
            onClick={() => setManual(!manual)}
          >
            {expanded ? "Show less" : "Show full content"}
          </button>
        ) : null}
        {onBurn ? (
          <button
            type="button"
            className="evidence-card-burn hit"
            aria-label={`Burn and ask again, evidence ${item.id}`}
            onClick={() => onBurn(item.id)}
          >
            <Flame />
            Burn and ask again
          </button>
        ) : null}
      </div>
    </article>
  );
}
