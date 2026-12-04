import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

export interface ThreadOverlayProps {
  /** The selected claim, or null. Nothing is drawn without one (Req 10.3). */
  claimId: string | null;
  /** Evidence IDs the claim cites that still exist. Order is kept. */
  evidenceIds: readonly string[];
}

export interface Thread {
  evidenceId: string;
  d: string;
  /** Claim end (x1, y1) and card end (x2, y2), relative to the overlay. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const THREAD_DURATION_S = 0.3;
export const DESKTOP_QUERY = "(min-width: 1100px)";

/** True at 1100px and wider. Treated as true when `matchMedia` is unavailable (jsdom). */
function useDesktop(): boolean {
  const read = () =>
    typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia(DESKTOP_QUERY).matches;
  const [desktop, setDesktop] = useState<boolean>(read);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setDesktop(query.matches);
    onChange();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function findByAttr(root: ParentNode, attr: string, value: string, cited = false): HTMLElement | null {
  const nodes = root.querySelectorAll<HTMLElement>(`[${attr}]`);
  for (const node of Array.from(nodes)) {
    if (node.getAttribute(attr) !== value) continue;
    // Compact rows share data-evidence-id; only cited cards are thread ends.
    if (cited && node.dataset.cited !== "true") continue;
    return node;
  }
  return null;
}

/** True when any part of the rect is inside the viewport. */
export function inViewport(rect: Pick<DOMRect, "top" | "bottom" | "left" | "right">): boolean {
  return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

const ELBOW_RADIUS = 8;

/**
 * Elbowed path from the answer card's left port to a cited card's right port, relative to `origin`.
 * It runs horizontally to the gutter midpoint, turns, runs vertically along it, then turns again
 * into the card's port.
 */
export function threadPath(claim: DOMRect, card: DOMRect, origin: DOMRect): string {
  const x1 = claim.left - origin.left;
  const y1 = claim.top + claim.height / 2 - origin.top;
  const x2 = card.right - origin.left;
  const y2 = card.top + card.height / 2 - origin.top;
  const gx = (x1 + x2) / 2;
  const dy = y2 - y1;
  if (dy === 0 || x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const sx = Math.sign(gx - x1) || -1; // horizontal direction of the first leg
  const sy = Math.sign(dy);
  const r = Math.min(ELBOW_RADIUS, Math.abs(dy) / 2, Math.abs(gx - x1));
  return (
    `M ${x1} ${y1} L ${gx - sx * r} ${y1} Q ${gx} ${y1} ${gx} ${y1 + sy * r} ` +
    `L ${gx} ${y2 - sy * r} Q ${gx} ${y2} ${gx + sx * r} ${y2} L ${x2} ${y2}`
  );
}

/**
 * Decorative threads from the selected claim to each cited, visible evidence card.
 * Render inside a `position: relative` wrapper around the columns.
 */
export function ThreadOverlay({ claimId, evidenceIds }: ThreadOverlayProps) {
  const reduced = useReducedMotion();
  const desktop = useDesktop();
  const svgRef = useRef<SVGSVGElement>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const idsKey = evidenceIds.join(",");

  const compute = useCallback(() => {
    const svg = svgRef.current;
    const root = svg?.parentElement;
    if (!root || claimId === null) {
      setThreads((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const claimEl = findByAttr(root, "data-claim-id", claimId);
    if (!claimEl) {
      setThreads((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const origin = root.getBoundingClientRect();
    // Start at the answer column's left edge, so the thread leaves the panel instead of crossing it.
    const column = claimEl.closest<HTMLElement>(".answer-col");
    const claimBox = claimEl.getBoundingClientRect();
    const claimRect = column
      ? new DOMRect(column.getBoundingClientRect().left, claimBox.top, claimBox.width, claimBox.height)
      : claimBox;
    const next: Thread[] = [];
    const seen = new Set<string>();
    for (const id of idsKey === "" ? [] : idsKey.split(",")) {
      if (seen.has(id)) continue;
      seen.add(id);
      const card = findByAttr(root, "data-evidence-id", id, true);
      if (!card) continue; // filtered out, burned or not rendered: skipped
      const cardRect = card.getBoundingClientRect();
      if (!inViewport(cardRect)) continue; // scrolled out of view: no thread
      next.push({
        evidenceId: id,
        d: threadPath(claimRect, cardRect, origin),
        x1: claimRect.left - origin.left,
        y1: claimRect.top + claimRect.height / 2 - origin.top,
        x2: cardRect.right - origin.left,
        y2: cardRect.top + cardRect.height / 2 - origin.top,
      });
    }
    setThreads((prev) =>
      prev.length === next.length &&
      prev.every((t, i) => t.evidenceId === next[i]?.evidenceId && t.d === next[i]?.d)
        ? prev
        : next,
    );
  }, [claimId, idsKey]);

  useLayoutEffect(() => {
    compute();
  }, [compute, desktop]);

  useEffect(() => {
    if (claimId === null || !desktop) return;
    // Coalesce resize, scroll and DOM events: at most one recompute per animation frame.
    let frame: number | null = null;
    const throttled = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        compute();
      });
    };
    window.addEventListener("resize", throttled);
    window.addEventListener("scroll", throttled, true);
    const root = svgRef.current?.parentElement;
    let observer: ResizeObserver | null = null;
    if (root && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(throttled);
      observer.observe(root);
    }
    // A filter change adds or removes cards without resizing the wrapper.
    let mutations: MutationObserver | null = null;
    if (root && typeof MutationObserver !== "undefined") {
      mutations = new MutationObserver(throttled);
      mutations.observe(root, { childList: true, subtree: true });
    }
    return () => {
      mutations?.disconnect();
      window.removeEventListener("resize", throttled);
      window.removeEventListener("scroll", throttled, true);
      observer?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [claimId, compute, desktop]);

  if (!desktop) return null; // Mobile_Layout has no gutters, so no overlay DOM.

  const shown = claimId === null ? [] : threads;

  return (
    <svg
      ref={svgRef}
      className="thread-overlay"
      aria-hidden="true"
      focusable="false"
      data-testid="thread-overlay"
      data-motion={reduced ? "off" : "on"}
    >
      {shown.map((t) => (
        <g key={`${claimId}:${t.evidenceId}`}>
          <motion.path
            className="thread-overlay__path"
            data-thread-for={t.evidenceId}
            d={t.d}
            fill="none"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: reduced ? 0 : THREAD_DURATION_S }}
          />
          <circle className="thread-overlay__dot" data-dot-for={t.evidenceId} data-end="card" cx={t.x2} cy={t.y2} r={4} aria-hidden="true" />
          <circle className="thread-overlay__dot" data-dot-for={t.evidenceId} data-end="claim" cx={t.x1} cy={t.y1} r={4} aria-hidden="true" />
        </g>
      ))}
    </svg>
  );
}
