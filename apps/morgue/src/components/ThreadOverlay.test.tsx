import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { THREAD_DURATION_S, ThreadOverlay, threadPath } from "./ThreadOverlay.js";

const originalRect = Element.prototype.getBoundingClientRect;
const originalResizeObserver = globalThis.ResizeObserver;

/** Elements declare their box as `data-box="left,top,width,height"`. */
function rectOf(el: Element): DOMRect {
  const raw = el.getAttribute("data-box");
  const [left = 0, top = 0, width = 0, height = 0] = raw ? raw.split(",").map(Number) : [];
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.getBoundingClientRect = function (this: Element) {
    return rectOf(this);
  };
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  clearMatchMedia();
  Element.prototype.getBoundingClientRect = originalRect;
  globalThis.ResizeObserver = originalResizeObserver;
});

interface Layout {
  claimId?: string | null;
  evidenceIds?: readonly string[];
  /** Cited cards present in the DOM. */
  cards?: readonly string[];
  /** Compact rows (not cited cards) present in the DOM. */
  rows?: readonly string[];
  withClaim?: boolean;
  delayMs?: number;
  hidden?: boolean;
}

function Scene({ claimId = "C1", evidenceIds = ["E001", "E002"], cards = ["E001", "E002"], rows = [], withClaim = true, delayMs, hidden }: Layout) {
  return (
    <div data-box="0,0,1000,600">
      <div>
        {cards.map((id, i) => (
          <article key={id} data-evidence-id={id} data-cited="true" data-box={`0,${i * 100},300,80`} />
        ))}
        {rows.map((id) => (
          <div key={id} data-evidence-id={id} data-cited="false" data-box="0,500,300,30" />
        ))}
      </div>
      {withClaim ? <div data-claim-id="C1" data-box="700,200,280,100" /> : null}
      <ThreadOverlay claimId={claimId} evidenceIds={evidenceIds} {...(delayMs !== undefined ? { delayMs } : {})} {...(hidden ? { hidden } : {})} />
    </div>
  );
}

const paths = () => document.querySelectorAll<SVGPathElement>("path.thread-overlay__path");

describe("ThreadOverlay", () => {
  it("draws one path per cited visible card", () => {
    render(<Scene />);
    const drawn = Array.from(paths()).map((p) => p.getAttribute("data-thread-for"));
    expect(drawn).toEqual(["E001", "E002"]);
    for (const p of Array.from(paths())) expect(p.getAttribute("d")).toMatch(/^M [\d.-]+ [\d.-]+ L /);
  });

  it("draws the Bézier from the claim's left edge to the card's right edge", () => {
    const d = threadPath(
      { left: 700, top: 200, width: 280, height: 100 } as DOMRect,
      { right: 300, top: 0, height: 80 } as DOMRect,
      { left: 0, top: 0 } as DOMRect,
    );
    expect(d).toBe("M 700 250 L 508 250 Q 500 250 500 242 L 500 48 Q 500 40 492 40 L 300 40");
  });

  it("draws nothing after the claim is deselected", () => {
    const { rerender } = render(<Scene />);
    expect(paths()).toHaveLength(2);
    rerender(<Scene claimId={null} />);
    expect(paths()).toHaveLength(0);
  });

  it("draws nothing for cards filtered out of the list", () => {
    render(<Scene cards={["E001"]} />);
    expect(Array.from(paths()).map((p) => p.getAttribute("data-thread-for"))).toEqual(["E001"]);
  });

  it("does not end a thread on a compact row of the same evidence", () => {
    render(<Scene cards={[]} rows={["E001", "E002"]} />);
    expect(paths()).toHaveLength(0);
  });

  it("skips a missing anchor and still draws the others", () => {
    render(<Scene evidenceIds={["E001", "E404", "E002"]} />);
    expect(Array.from(paths()).map((p) => p.getAttribute("data-thread-for"))).toEqual(["E001", "E002"]);
  });

  it("draws nothing when the claim element is missing", () => {
    render(<Scene withClaim={false} />);
    expect(paths()).toHaveLength(0);
  });

  it("draws with a 1400 dash path over 900ms and honours the start delay", () => {
    render(<Scene />);
    expect(THREAD_DURATION_S).toBe(0.9);
    for (const p of Array.from(paths())) {
      expect(p.getAttribute("pathLength")).toBe("1400");
      expect(p.getAttribute("data-draw-delay")).toBe("0");
    }
    const css = readCss();
    expect(css).toMatch(/\.thread-overlay__path\s*\{[^}]*animation:\s*thread-draw\s+900ms\s+cubic-bezier\(0\.4,\s*0,\s*0\.2,\s*1\)/);
    const motionCssText = readFileSync(resolve(__dirname, "../styles/motion.css"), "utf8");
    expect(motionCssText).toMatch(/@keyframes thread-draw\s*\{\s*from\s*\{\s*stroke-dashoffset:\s*1400;\s*\}\s*to\s*\{\s*stroke-dashoffset:\s*0;/);
  });
  it("passes a start delay to each Thread and hides them on request", () => {
    const { rerender } = render(<Scene delayMs={2900} />);
    for (const p of Array.from(paths())) expect(p.getAttribute("data-draw-delay")).toBe("2900");
    rerender(<Scene delayMs={2900} hidden />);
    expect(paths()).toHaveLength(0);
  });
  it("draws instantly under reduced motion", () => {
    setReducedMotion(true);
    render(<Scene delayMs={2900} />);
    expect(screen.getByTestId("thread-overlay").getAttribute("data-motion")).toBe("off");
    expect(paths()).toHaveLength(2);
    for (const p of Array.from(paths())) expect(p.getAttribute("data-draw-delay")).toBe("0");
  });
  it("draws aria-hidden end dots at each card end and the claim end", () => {
    render(<Scene />);
    const dots = Array.from(document.querySelectorAll<SVGCircleElement>("circle.thread-overlay__dot"));
    expect(dots).toHaveLength(4);
    for (const dot of dots) expect(dot.getAttribute("aria-hidden")).toBe("true");
    const card = dots.find((d) => d.dataset.dotFor === "E001" && d.dataset.end === "card");
    expect(card?.getAttribute("cx")).toBe("300");
    expect(card?.getAttribute("cy")).toBe("40");
    const claim = dots.find((d) => d.dataset.dotFor === "E001" && d.dataset.end === "claim");
    expect(claim?.getAttribute("cx")).toBe("700");
    expect(claim?.getAttribute("cy")).toBe("250");
  });

  it("fades dots in 600ms after the draw starts (opacity only) with a reduced-motion final state", () => {
    const css = readCss();
    expect(css).toMatch(/\.thread-overlay__dot\s*\{[^}]*animation:\s*thread-dot-in\s+300ms\s+ease\s+calc\(var\(--thread-delay,\s*0ms\)\s*\+\s*600ms\)/);
    const motionCss = readFileSync(resolve(__dirname, "../styles/motion.css"), "utf8");
    expect(motionCss).toMatch(/@keyframes thread-dot-in\s*\{\s*from\s*\{\s*opacity:\s*0;\s*\}\s*to\s*\{\s*opacity:\s*1;\s*\}\s*\}/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.thread-overlay__dot\s*\{[^}]*animation:\s*none;[^}]*opacity:\s*1/);
  });

  it("is hidden from assistive technology and ignores pointer events", () => {
    render(<Scene />);
    const svg = screen.getByTestId("thread-overlay");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.textContent).toBe("");
    // jsdom applies no stylesheet, so the rule is read from the CSS source.
    const css = readCss();
    expect(css).toMatch(/\.thread-overlay\s*\{[^}]*pointer-events:\s*none/);
  });
});

describe("ThreadOverlay frame coalescing and viewport (Req 13.9, 13.10, 7.3)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("recomputes once per animation frame however many resize and scroll events fire", () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => callbacks.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    render(<Scene />);
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect");
    spy.mockClear();
    for (let i = 0; i < 20; i++) {
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("scroll"));
    }
    expect(callbacks).toHaveLength(1);
    expect(spy).not.toHaveBeenCalled();
    callbacks[0]!(0);
    const afterFrame = spy.mock.calls.length;
    expect(afterFrame).toBeGreaterThan(0);
    // The next event schedules a new frame.
    window.dispatchEvent(new Event("resize"));
    expect(callbacks).toHaveLength(2);
    spy.mockRestore();
  });

  it("skips cards that are off the viewport", () => {
    const rect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const r = rect.call(this);
      return this.getAttribute("data-evidence-id") === "E002" ? ({ ...r, top: 5000, bottom: 5080 } as DOMRect) : r;
    };
    render(<Scene />);
    expect(Array.from(paths()).map((p) => p.getAttribute("data-thread-for"))).toEqual(["E001"]);
  });

  it("renders no overlay DOM below 1100px and keeps it behind panels", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        onchange: null,
        dispatchEvent: () => false,
      }),
    });
    render(<Scene />);
    expect(screen.queryByTestId("thread-overlay")).toBeNull();
    expect(document.querySelector("svg.thread-overlay")).toBeNull();
    expect(readCss()).toMatch(/\.thread-overlay\s*\{[^}]*z-index:\s*0/);
  });
});

function readCss(): string {
  return readFileSync(resolve(__dirname, "IncidentPage.css"), "utf8");
}
