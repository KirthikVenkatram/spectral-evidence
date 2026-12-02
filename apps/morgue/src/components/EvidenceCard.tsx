import { useState } from "react";
import type { EvidenceItem } from "@spectral/schema";
import { splitByQuote, type ContentSegment } from "../domain/quoteMark.js";
import "./EvidenceBoard.css";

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
}

/** Evidence_Card (Req 6.2, 6.3, 6.5, 6.8, 7.2, 7.3, 7.7, 7.9, 7.11). Content is rendered as text nodes and <mark> only. */
export function EvidenceCard({ item, quotes, selectedClaimId, onBurn }: EvidenceCardProps) {
  const highlighted = quotes !== undefined;
  const cited = quotes ?? [];
  const [manual, setManual] = useState(false);
  // Reset the manual expansion when the cited quotes need to be visible (derived state pattern).
  const needsExpand = highlighted && quoteOutsidePreview(item.content, cited);
  const quoteKey = needsExpand ? `${selectedClaimId ?? ""}|${cited.join("\u0000")}` : "";
  const [seenKey, setSeenKey] = useState("");
  if (quoteKey !== seenKey) {
    setSeenKey(quoteKey);
    if (needsExpand) setManual(true);
  }
  const expanded = manual;
  const truncatable = item.content.length > PREVIEW_CHARS;
  const shown = expanded || !truncatable ? item.content : item.content.slice(0, PREVIEW_CHARS);
  const segments = markSegments(shown, cited);
  const headingId = `evidence-heading-${item.id}`;

  return (
    <article
      className="evidence-card"
      id={`evidence-${item.id}`}
      data-evidence-id={item.id}
      data-highlighted={highlighted ? "true" : undefined}
      tabIndex={-1}
      aria-labelledby={headingId}
    >
      <header className="evidence-card-header">
        <h3 id={headingId} className="evidence-card-id">
          {item.id}
          {highlighted && selectedClaimId ? (
            <span className="visually-hidden"> cited by claim {selectedClaimId}</span>
          ) : null}
        </h3>
        <span className="evidence-card-kind">{item.kind}</span>
        <time className="evidence-card-time" dateTime={item.capturedAt}>
          {item.capturedAt}
        </time>
        {highlighted ? (
          <span className="evidence-card-badge" aria-hidden="true">
            cited
          </span>
        ) : null}
      </header>
      <pre className="evidence-card-content" data-truncated={!expanded && truncatable ? "true" : undefined}>
        {segments.map((seg, i) =>
          seg.marked ? (
            <mark key={i} className="quote-mark">
              {seg.text}
            </mark>
          ) : (
            seg.text
          ),
        )}
      </pre>
      <div className="evidence-card-actions">
        {truncatable ? (
          <button type="button" className="evidence-card-toggle" aria-expanded={expanded} onClick={() => setManual(!manual)}>
            {expanded ? "Show less" : "Show full content"}
          </button>
        ) : null}
        {onBurn ? (
          <button
            type="button"
            className="evidence-card-burn"
            aria-label={`Burn evidence ${item.id}`}
            onClick={() => onBurn(item.id)}
          >
            Burn
          </button>
        ) : null}
      </div>
    </article>
  );
}
