import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { motion } from "motion/react";
import { REMOVED_REASON, type Claim, type EvidenceBundle } from "@spectral/schema";
import { prefersReducedMotion, useReducedMotion } from "../hooks/useReducedMotion.js";
import { citedQuotesFor, claimIdsCiting } from "../domain/claimSource.js";
import { kindLabel } from "../domain/evidenceSummary.js";
import { BurnedGrave, EmptyGrave } from "./EmptyGrave.js";
import { EvidenceCard } from "./EvidenceCard.js";
import { FilterControl, type EvidenceFilter } from "./FilterControl.js";
import "./EvidenceBoard.css";

export const NO_CITED_TEXT = "No evidence is cited yet. Summon an answer to see which evidence it rests on.";
export const NOTHING_MISSING_TEXT = "Nothing is missing.";

/** Imperative handle the Incident_Page can use via `ref`. */
export interface EvidenceBoardHandle {
  /** Scrolls the first cited card into view (instant under prefers-reduced-motion). */
  scrollToFirstCited(): void;
  /** Moves keyboard focus to the card with this evidence ID. Returns false if absent. */
  focusCard(evidenceId: string): boolean;
  /** Moves keyboard focus to the first evidence card in document order. Returns false if none. */
  focusFirstCard(): boolean;
}

export interface EvidenceBoardProps {
  bundle: EvidenceBundle;
  /** Cited evidence IDs of the selected claim, mapped to that claim's quotes for each ID. */
  highlightedCitations?: ReadonlyMap<string, readonly string[]>;
  selectedClaimId?: string | null;
  /** When provided, each card and row shows a Burn button. */
  onBurn?: (id: string) => void;
  /** When set (or changed), keyboard focus moves to that card. */
  focusEvidenceId?: string | null;
  /**
   * The loaded (unburned) bundle. When given, `bundle` is the Working_Bundle and each
   * burned item is listed in the Gone section.
   */
  original?: EvidenceBundle;
  /**
   * IDs cited by any claim of the displayed answer. Cited items are cards, the rest are compact
   * rows. When omitted, every item is a card.
   */
  citedIds?: ReadonlySet<string>;
  /** The displayed claims, used to show which claims cite each card. */
  claims?: readonly Pick<Claim, "id" | "citations">[];
  ref?: Ref<EvidenceBoardHandle>;
}

/** Length of the ember-to-ash dissolve (Req 10.4). */
export const DISSOLVE_MS = 600;
/** Safety timer: removes any ghost still mounted if the animation callback never fires. */
export const DISSOLVE_SAFETY_MS = 700;

interface Ghost {
  id: string;
  label: string;
  top: number;
  left: number;
  width: number;
  height: number;
}

const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Evidence_Board (Req 6, 7.2-7.5). Items ordered by evidence ID ascending within each group. */
export function EvidenceBoard({
  bundle,
  highlightedCitations,
  selectedClaimId = null,
  onBurn,
  focusEvidenceId = null,
  original,
  citedIds,
  claims,
  ref,
}: EvidenceBoardProps) {
  const rootRef = useRef<HTMLElement>(null);
  const [filter, setFilter] = useState<EvidenceFilter>("all");

  const live = useMemo(() => [...bundle.evidence].sort(byId), [bundle.evidence]);
  const cards = useMemo(() => live.filter((e) => citedIds === undefined || citedIds.has(e.id)), [live, citedIds]);
  const rows = useMemo(() => live.filter((e) => citedIds !== undefined && !citedIds.has(e.id)), [live, citedIds]);

  // Burned items, in ID order, plus the missing records that are not burn records.
  const burned = useMemo(() => {
    if (!original) return [];
    const present = new Set(bundle.evidence.map((e) => e.id));
    return [...original.evidence].sort(byId).filter((e) => !present.has(e.id));
  }, [original, bundle.evidence]);
  const missing = useMemo(
    () => (original ? bundle.missingEvidence.filter((m) => m.reason !== REMOVED_REASON) : bundle.missingEvidence),
    [original, bundle.missingEvidence],
  );
  const goneCount = burned.length + missing.length;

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

  const focusFirstCard = useCallback((): boolean => {
    const el = rootRef.current?.querySelector<HTMLElement>("[data-evidence-id]");
    if (!el) return false;
    el.focus();
    return true;
  }, []);

  useImperativeHandle(
    ref,
    () => ({ scrollToFirstCited, focusCard, focusFirstCard }),
    [scrollToFirstCited, focusCard, focusFirstCard],
  );

  // Req 7.4: scroll when the selected claim changes.
  useEffect(() => {
    if (selectedClaimId) scrollToFirstCited();
  }, [selectedClaimId, scrollToFirstCited]);

  // Req 7.5: focus the requested card.
  useEffect(() => {
    if (focusEvidenceId) focusCard(focusEvidenceId);
  }, [focusEvidenceId, focusCard]);

  // Burn dissolve (Req 10.4 to 10.6). A visual layer only: the domain state has already changed.
  // After each commit we remember where every live item sits. When an item leaves the live set,
  // a text-free ghost plays ember-to-ash at its last position for 600 ms.
  const reduced = useReducedMotion();
  const lastRects = useRef(new Map<string, Ghost>());
  const lastLive = useRef<Set<string>>(new Set(bundle.evidence.map((e) => e.id)));
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  useLayoutEffect(() => {
    const now = new Set(live.map((e) => e.id));
    const removed: Ghost[] = [];
    for (const id of lastLive.current) {
      const was = lastRects.current.get(id);
      if (!now.has(id) && was) removed.push(was);
    }
    if (removed.length > 0 && !reduced) setGhosts((g) => [...g, ...removed.filter((r) => !g.some((x) => x.id === r.id))]);

    const root = rootRef.current?.getBoundingClientRect();
    const next = new Map<string, Ghost>();
    if (root) {
      for (const item of live) {
        const el = findCard(item.id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        next.set(item.id, {
          id: item.id,
          label: `${item.id} ${kindLabel(item.kind)}`,
          top: r.top - root.top,
          left: r.left - root.left,
          width: r.width,
          height: r.height,
        });
      }
    }
    lastRects.current = next;
    lastLive.current = now;
  });
  useEffect(() => {
    if (ghosts.length === 0) return;
    const timer = window.setTimeout(() => setGhosts([]), DISSOLVE_SAFETY_MS);
    return () => window.clearTimeout(timer);
  }, [ghosts]);

  const showLive = filter !== "missing";
  const showGone = filter !== "cited" && (goneCount > 0 || filter === "missing");
  const liveCards = filter === "all" || filter === "cited" ? cards : [];
  const liveRows = filter === "all" ? rows : [];

  return (
    <section
      className="evidence-board glass"
      aria-label="Evidence board"
      ref={rootRef}
      data-motion={reduced ? "off" : "on"}
    >
      <div className="evidence-board__head">
        <div className="evidence-board__titles">
          <h2 className="evidence-board-title">Evidence</h2>
          <p className="evidence-board__sub">what the pod left behind</p>
        </div>
        <FilterControl
          value={filter}
          onChange={setFilter}
          counts={{ all: live.length + goneCount, cited: cards.length, missing: goneCount }}
        />
      </div>

      {showLive && (liveCards.length > 0 || liveRows.length > 0) ? (
        <div className="evidence-cards">
          {liveCards.map((item) => (
            <EvidenceCard
              key={item.id}
              item={item}
              quotes={selectedClaimId ? highlightedCitations?.get(item.id) : undefined}
              selectedClaimId={selectedClaimId}
              onBurn={onBurn}
              citedBy={citedIds && claims ? claimIdsCiting(claims, item.id) : undefined}
              citedQuotes={claims ? citedQuotesFor(claims, item.id) : undefined}
            />
          ))}
          {liveRows.length > 0 ? (
            <div className="evidence-rows" role="group" aria-label="Not cited">
              <p className="evidence-board-subtitle evidence-rows__title" aria-hidden="true">
                Not cited
              </p>
              {liveRows.map((item) => (
                <EvidenceCard key={item.id} item={item} variant="row" onBurn={onBurn} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {filter === "cited" && cards.length === 0 ? <p className="evidence-board__empty">{NO_CITED_TEXT}</p> : null}

      {showGone && goneCount > 0 ? (
        <section className="gone" aria-label="Gone">
          <h3 className="evidence-board-subtitle gone__title">
            Gone <span className="gone__count">{goneCount}</span>
          </h3>
          <ul className="empty-graves">
            {burned.map((item) => (
              <BurnedGrave key={item.id} id={item.id} name={kindLabel(item.kind)} />
            ))}
            {missing.map((record, i) => (
              <EmptyGrave key={`${record.kind}-${i}`} record={record} />
            ))}
          </ul>
        </section>
      ) : null}

      {filter === "missing" && goneCount === 0 ? <p className="evidence-board__empty">{NOTHING_MISSING_TEXT}</p> : null}

      {ghosts.length > 0 ? (
        <div className="dissolve-layer" aria-hidden="true" data-testid="dissolve-layer">
          {ghosts.map((g) => (
            <motion.div
              key={g.id}
              className="dissolve-ghost"
              data-testid="dissolve-ghost"
              data-label={g.label}
              inert
              style={{ top: g.top, left: g.left, width: g.width, height: g.height }}
              initial={{ opacity: 1, scaleY: 1, filter: "blur(0px)", backgroundColor: "rgba(251,191,36,0.45)" }}
              animate={{
                opacity: 0,
                scaleY: 0.6,
                filter: "blur(6px)",
                backgroundColor: ["rgba(251,191,36,0.45)", "rgba(251,113,133,0.35)", "rgba(107,115,133,0)"],
              }}
              transition={{ duration: DISSOLVE_MS / 1000, ease: "easeOut" }}
              onAnimationComplete={() => setGhosts((all) => all.filter((x) => x.id !== g.id))}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
