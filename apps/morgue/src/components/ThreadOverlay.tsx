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
}

export const THREAD_DURATION_S = 0.3;
const THROTTLE_MS = 100;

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

/** Cubic Bézier from the claim's left edge to a card's right edge, relative to `origin`. */
export function threadPath(claim: DOMRect, card: DOMRect, origin: DOMRect): string {
  const x1 = claim.left - origin.left;
  const y1 = claim.top + claim.height / 2 - origin.top;
  const x2 = card.right - origin.left;
  const y2 = card.top + card.height / 2 - origin.top;
  const dx = Math.max(40, Math.abs(x1 - x2) / 2);
  return `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
}

/**
 * Decorative threads from the selected claim to each cited, visible evidence card.
 * Render inside a `position: relative` wrapper around the columns.
 */
export function ThreadOverlay({ claimId, evidenceIds }: ThreadOverlayProps) {
  const reduced = useReducedMotion();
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
      next.push({ evidenceId: id, d: threadPath(claimRect, cardRect, origin) });
    }
    setThreads((prev) =>
      prev.length === next.length && prev.every((t, i) => t.evidenceId === next[i]?.evidenceId && t.d === next[i]?.d)
        ? prev
        : next,
    );
  }, [claimId, idsKey]);

  useLayoutEffect(() => {
    compute();
  }, [compute]);

  useEffect(() => {
    if (claimId === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = 0;
    const throttled = () => {
      const wait = THROTTLE_MS - (Date.now() - last);
      if (wait <= 0) {
        last = Date.now();
        compute();
      } else if (timer === null) {
        timer = setTimeout(() => {
          timer = null;
          last = Date.now();
          compute();
        }, wait);
      }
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
      if (timer !== null) clearTimeout(timer);
    };
  }, [claimId, compute]);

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
        <motion.path
          key={`${claimId}:${t.evidenceId}`}
          className="thread-overlay__path"
          data-thread-for={t.evidenceId}
          d={t.d}
          fill="none"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: reduced ? 0 : THREAD_DURATION_S }}
        />
      ))}
    </svg>
  );
}
