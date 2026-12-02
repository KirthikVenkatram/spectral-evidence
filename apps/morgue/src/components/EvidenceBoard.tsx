import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import { REMOVED_REASON, type EvidenceBundle } from "@spectral/schema";
import { BURNED_TEXT, EmptyGrave } from "./EmptyGrave.js";
import { EvidenceCard } from "./EvidenceCard.js";
import "./EvidenceBoard.css";

/** Imperative handle the Incident_Page can use via `ref`. */
export interface EvidenceBoardHandle {
  /** Scrolls the first cited card into view (instant under prefers-reduced-motion). */
  scrollToFirstCited(): void;
  /** Moves keyboard focus to the card with this evidence ID. Returns false if absent. */
  focusCard(evidenceId: string): boolean;
}

export interface EvidenceBoardProps {
  bundle: EvidenceBundle;
  /** Cited evidence IDs of the selected claim, mapped to that claim's quotes for each ID. */
  highlightedCitations?: ReadonlyMap<string, readonly string[]>;
  selectedClaimId?: string | null;
  /** When provided, each card shows a Burn button. */
  onBurn?: (id: string) => void;
  /** When set (or changed), keyboard focus moves to that card. */
  focusEvidenceId?: string | null;
  /**
   * The loaded (unburned) bundle. When given, `bundle` is the Working_Bundle and each
   * burned card is replaced in place by an Empty_Grave (Req 10.3).
   */
  original?: EvidenceBundle;
  ref?: Ref<EvidenceBoardHandle>;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Evidence_Board (Req 6, 7.2-7.5). Cards ordered by evidence ID ascending. */
export function EvidenceBoard({
  bundle,
  highlightedCitations,
  selectedClaimId = null,
  onBurn,
  focusEvidenceId = null,
  original,
  ref,
}: EvidenceBoardProps) {
  const rootRef = useRef<HTMLElement>(null);
  const cards = useMemo(
    () => [...bundle.evidence].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    [bundle.evidence],
  );
  // Slots in ID order: live cards plus, in the same position, a grave per burned item.
  const slots = useMemo(() => {
    if (!original) return cards.map((item) => ({ item, burned: false }));
    const live = new Set(bundle.evidence.map((e) => e.id));
    return [...original.evidence]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((item) => ({ item, burned: !live.has(item.id) }));
  }, [original, bundle.evidence, cards]);
  // Burned items are shown in place, so their records are not repeated in the missing list.
  const missing = useMemo(
    () => (original ? bundle.missingEvidence.filter((m) => m.reason !== REMOVED_REASON) : bundle.missingEvidence),
    [original, bundle.missingEvidence],
  );

  const findCard = useCallback((id: string): HTMLElement | null => {
    const nodes = rootRef.current?.querySelectorAll<HTMLElement>("[data-evidence-id]") ?? [];
    for (const node of nodes) if (node.dataset["evidenceId"] === id) return node;
    return null;
  }, []);

  const firstCitedId = useMemo(
    () => cards.find((c) => highlightedCitations?.has(c.id))?.id ?? null,
    [cards, highlightedCitations],
  );
  const firstCitedRef = useRef(firstCitedId);
  firstCitedRef.current = firstCitedId;

  const scrollToFirstCited = useCallback(() => {
    const id = firstCitedRef.current;
    const el = id ? findCard(id) : null;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: prefersReducedMotion() ? "instant" : "smooth", block: "center" });
    }
  }, [findCard]);

  const focusCard = useCallback(
    (id: string): boolean => {
      const el = findCard(id);
      if (!el) return false;
      el.focus();
      return true;
    },
    [findCard],
  );

  useImperativeHandle(ref, () => ({ scrollToFirstCited, focusCard }), [scrollToFirstCited, focusCard]);

  // Req 7.4: scroll when the selected claim changes.
  useEffect(() => {
    if (selectedClaimId) scrollToFirstCited();
  }, [selectedClaimId, scrollToFirstCited]);

  // Req 7.5: focus the requested card.
  useEffect(() => {
    if (focusEvidenceId) focusCard(focusEvidenceId);
  }, [focusEvidenceId, focusCard]);

  return (
    <section className="evidence-board" aria-label="Evidence board" ref={rootRef}>
      <h2 className="evidence-board-title">Evidence</h2>
      <div className="evidence-cards">
        {slots.map(({ item, burned }) =>
          burned ? (
            <div key={item.id} className="empty-grave empty-grave--burned" data-burned-id={item.id}>
              <span className="empty-grave-kind">
                {item.id} {item.kind}
              </span>
              <span className="empty-grave-reason">{BURNED_TEXT}</span>
            </div>
          ) : (
            <EvidenceCard
              key={item.id}
              item={item}
              quotes={selectedClaimId ? highlightedCitations?.get(item.id) : undefined}
              selectedClaimId={selectedClaimId}
              onBurn={onBurn}
            />
          ),
        )}
      </div>
      {missing.length > 0 ? (
        <>
          <h3 className="evidence-board-subtitle">Missing evidence</h3>
          <ul className="empty-graves">
            {missing.map((record, i) => (
              <EmptyGrave key={`${record.kind}-${i}`} record={record} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
