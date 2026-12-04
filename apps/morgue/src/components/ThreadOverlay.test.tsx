import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { THREAD_DURATION_S, ThreadOverlay, threadPath } from "./ThreadOverlay.js";

// Motion is replaced by a plain <path> that exposes the animation props it was given.
vi.mock("motion/react", () => ({
  motion: {
    path: (props: {
      d: string;
      className?: string;
      initial?: unknown;
      animate?: { pathLength?: number };
      transition?: { duration?: number };
      "data-thread-for"?: string;
    }) => (
      <path
        className={props.className}
        d={props.d}
        data-thread-for={props["data-thread-for"]}
        data-initial={JSON.stringify(props.initial)}
        data-animate={JSON.stringify(props.animate)}
        data-duration={String(props.transition?.duration)}
      />
    ),
  },
}));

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
}

function Scene({ claimId = "C1", evidenceIds = ["E001", "E002"], cards = ["E001", "E002"], rows = [], withClaim = true }: Layout) {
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
      <ThreadOverlay claimId={claimId} evidenceIds={evidenceIds} />
    </div>
  );
}

const paths = () => document.querySelectorAll<SVGPathElement>("path.thread-overlay__path");

describe("ThreadOverlay", () => {
  it("draws one path per cited visible card", () => {
    render(<Scene />);
    const drawn = Array.from(paths()).map((p) => p.getAttribute("data-thread-for"));
    expect(drawn).toEqual(["E001", "E002"]);
    for (const p of Array.from(paths())) expect(p.getAttribute("d")).toMatch(/^M [\d.-]+ [\d.-]+ C /);
  });

  it("draws the Bézier from the claim's left edge to the card's right edge", () => {
    const d = threadPath(
      { left: 700, top: 200, width: 280, height: 100 } as DOMRect,
      { right: 300, top: 0, height: 80 } as DOMRect,
      { left: 0, top: 0 } as DOMRect,
    );
    expect(d.startsWith("M 700 250 C ")).toBe(true);
    expect(d.endsWith(", 300 40")).toBe(true);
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

  it("animates pathLength over 0.3 s", () => {
    render(<Scene />);
    expect(THREAD_DURATION_S).toBe(0.3);
    for (const p of Array.from(paths())) {
      expect(p.getAttribute("data-initial")).toBe(JSON.stringify({ pathLength: 0 }));
      expect(p.getAttribute("data-animate")).toBe(JSON.stringify({ pathLength: 1 }));
      expect(p.getAttribute("data-duration")).toBe("0.3");
    }
  });

  it("draws instantly under reduced motion", () => {
    setReducedMotion(true);
    render(<Scene />);
    expect(screen.getByTestId("thread-overlay").getAttribute("data-motion")).toBe("off");
    expect(paths()).toHaveLength(2);
    for (const p of Array.from(paths())) {
      expect(p.getAttribute("data-duration")).toBe("0");
      expect(p.getAttribute("data-initial")).toBe("false");
    }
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

function readCss(): string {
  return readFileSync(resolve(__dirname, "IncidentPage.css"), "utf8");
}
