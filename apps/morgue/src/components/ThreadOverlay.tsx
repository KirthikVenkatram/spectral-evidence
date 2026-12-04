import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

export interface ThreadOverlayProps {
  /** The selected claim, or null. Nothing is drawn without one (Req 10.3). */
  claimId: string | null;
  /** Evidence IDs the claim cites that still exist. Order is kept. */
  evidenceIds: readonly string[];
  /** Hide every Thread at once (Burn_Sequence, Req 16.9). The DOM is removed, so showing again redraws. */
  hidden?: boolean;
  /** Wait this long before the draw starts. Read once when a Thread mounts (Req 16.7, 16.10). */
  delayMs?: number;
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

export const THREAD_DURATION_S = 0.9;
/** Normalised path length, so the 1400 → 0 dash offset covers any route. */
export const THREAD_DASH = 1400;
/** The end dots fade in this long after the draw starts. */
export const THREAD_DOT_DELAY_MS = 600;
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
/** Gap between the columns, and so the width of every gutter and of the strip above them. */
export const GUTTER_PX = 20;
/** Spacing between parallel threads that share a gutter. */
const LANE_PX = 3;

/**
 * A route that leaves the answer card to the left, climbs the right gutter, crosses the gap above the
 * columns, drops down the left gutter and ends at the evidence panel's right edge at the card's height.
 * All values are relative to the overlay.
 */
export interface GutterRoute {
  /** x of the vertical leg in the gutter left of the answer column. */
  rightGutterX: number;
  /** y of the horizontal leg in the gap above the columns. */
  topY: number;
  /** x of the vertical leg in the gutter right of the evidence column. */
  leftGutterX: number;
  /** Where the thread ends: the evidence panel's right edge. */
  endX: number;
  endY: number;
}

/** Offset of thread `i` of `n` from the gutter's centre line, so parallel threads do not overlap. */
export function laneOffset(i: number, n: number): number {
  return (i - (n - 1) / 2) * LANE_PX;
}

/** Rounded polyline through `pts`; each corner's radius is capped at half of each adjoining leg. */
function roundedPath(pts: ReadonlyArray<readonly [number, number]>): string {
  const first = pts[0]!;
  let d = `M ${first[0]} ${first[1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]!;
    const [cx, cy] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    const inLen = Math.abs(cx - px) + Math.abs(cy - py);
    const outLen = Math.abs(nx - cx) + Math.abs(ny - cy);
    const r = Math.min(ELBOW_RADIUS, inLen / 2, outLen / 2);
    const ux = Math.sign(cx - px);
    const uy = Math.sign(cy - py);
    const vx = Math.sign(nx - cx);
    const vy = Math.sign(ny - cy);
    d += ` L ${cx - ux * r} ${cy - uy * r} Q ${cx} ${cy} ${cx + vx * r} ${cy + vy * r}`;
  }
  const last = pts[pts.length - 1]!;
  return `${d} L ${last[0]} ${last[1]}`;
}

function gutterPath(x1: number, y1: number, r: GutterRoute): string {
  return roundedPath([
    [x1, y1],
    [r.rightGutterX, y1],
    [r.rightGutterX, r.topY],
    [r.leftGutterX, r.topY],
    [r.leftGutterX, r.endY],
    [r.endX, r.endY],
  ]);
}

/**
 * Elbowed path from the answer card's left port to a cited card's right port, relative to `origin`.
 * It runs horizontally to the gutter midpoint, turns, runs vertically along it, then turns again
 * into the card's port.
 */
export function threadPath(claim: DOMRect, card: DOMRect, origin: DOMRect, route?: GutterRoute): string {
  if (route) return gutterPath(claim.left - origin.left, claim.top + claim.height / 2 - origin.top, route);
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
function ThreadGroup({ thread: t, delayMs, reduced }: { thread: Thread; delayMs: number; reduced: boolean }) {
  // The delay is fixed when the Thread mounts, so later page timers never restart a drawn Thread.
  const [delay] = useState(reduced ? 0 : delayMs);
  const style = { ["--thread-delay" as string]: `${delay}ms` } as CSSProperties;
  return (
    <g style={style}>
      <path
        className="thread-overlay__path"
        data-thread-for={t.evidenceId}
        data-draw-delay={delay}
        d={t.d}
        fill="none"
        pathLength={THREAD_DASH}
      />
      <circle className="thread-overlay__dot" data-dot-for={t.evidenceId} data-end="card" cx={t.x2} cy={t.y2} r={4} aria-hidden="true" />
      <circle className="thread-overlay__dot" data-dot-for={t.evidenceId} data-end="claim" cx={t.x1} cy={t.y1} r={4} aria-hidden="true" />
    </g>
  );
}

export function ThreadOverlay({ claimId, evidenceIds, hidden = false, delayMs = 0 }: ThreadOverlayProps) {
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
    const visible: Array<{ id: string; cardRect: DOMRect; panel: HTMLElement | null }> = [];
    const seen = new Set<string>();
    for (const id of idsKey === "" ? [] : idsKey.split(",")) {
      if (seen.has(id)) continue;
      seen.add(id);
      const card = findByAttr(root, "data-evidence-id", id, true);
      if (!card) continue; // filtered out, burned or not rendered: skipped
      const cardRect = card.getBoundingClientRect();
      if (!inViewport(cardRect)) continue; // scrolled out of view: no thread
      visible.push({ id, cardRect, panel: card.closest<HTMLElement>(".evidence-board") });
    }
    const x1 = claimRect.left - origin.left;
    const y1 = claimRect.top + claimRect.height / 2 - origin.top;
    const next: Thread[] = visible.map(({ id, cardRect, panel }, i) => {
      const y2 = cardRect.top + cardRect.height / 2 - origin.top;
      // Gutter route: only when the evidence panel really sits left of the answer column.
      const panelRight = panel ? panel.getBoundingClientRect().right - origin.left : null;
      if (panelRight !== null && panelRight + GUTTER_PX / 2 < x1 - GUTTER_PX / 2) {
        const lane = laneOffset(i, visible.length);
        const route: GutterRoute = {
          rightGutterX: x1 - GUTTER_PX / 2 + lane,
          topY: -GUTTER_PX / 2 + lane,
          leftGutterX: panelRight + GUTTER_PX / 2 + lane,
          endX: panelRight,
          endY: y2,
        };
        return { evidenceId: id, d: threadPath(claimRect, cardRect, origin, route), x1, y1, x2: panelRight, y2 };
      }
      return {
        evidenceId: id,
        d: threadPath(claimRect, cardRect, origin),
        x1,
        y1,
        x2: cardRect.right - origin.left,
        y2,
      };
    });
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

  const shown = claimId === null || hidden ? [] : threads;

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
        <ThreadGroup key={`${claimId}:${t.evidenceId}`} thread={t} delayMs={delayMs} reduced={reduced} />
      ))}
    </svg>
  );
}
