import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMatchMedia } from "../testing/motion.js";
import { ThreadOverlay, threadPath } from "./ThreadOverlay.js";

// Req 1.5, 13.8-13.10, 18.7: threads sit behind opaque panels, show only in gutters,
// skip off-viewport cards, and recompute per frame on resize and scroll.

vi.mock("motion/react", () => ({
  motion: {
    path: (props: { d: string; className?: string; "data-thread-for"?: string }) => (
      <path className={props.className} d={props.d} data-thread-for={props["data-thread-for"]} />
    ),
  },
}));

const originalRect = Element.prototype.getBoundingClientRect;
const originalResizeObserver = globalThis.ResizeObserver;

function rectOf(el: Element): DOMRect {
  const raw = el.getAttribute("data-box");
  const [left = 0, top = 0, width = 0, height = 0] = raw ? raw.split(",").map(Number) : [];
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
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
  vi.unstubAllGlobals();
  Element.prototype.getBoundingClientRect = originalRect;
  globalThis.ResizeObserver = originalResizeObserver;
});

const css = (file: string) => readFileSync(resolve(__dirname, file), "utf8");
const paths = () => Array.from(document.querySelectorAll<SVGPathElement>("path.thread-overlay__path"));

function Scene() {
  return (
    <div data-box="0,0,1000,600">
      <article data-evidence-id="E001" data-cited="true" data-box="0,0,300,80" />
      <div className="answer-col" data-box="700,0,300,600">
        <div data-claim-id="C1" data-box="720,200,260,100" />
      </div>
      <ThreadOverlay claimId="C1" evidenceIds={["E001"]} />
    </div>
  );
}

describe("ThreadOverlay stacking and gutters (Req 1.5, 13.8, 18.7)", () => {
  it("stacks the overlay below every panel column", () => {
    const page = css("IncidentPage.css");
    const overlayZ = /\.thread-overlay\s*\{[^}]*z-index:\s*(-?\d+)/.exec(page)?.[1];
    const panelRule = /\.incident__columns > \.evidence-board,\s*\.incident__columns > \.dial-col,\s*\.incident__columns > \.answer-col\s*\{([^}]*)\}/.exec(page)?.[1] ?? "";
    expect(overlayZ).toBeDefined();
    expect(panelRule).toMatch(/position:\s*relative/);
    const panelZ = /z-index:\s*(-?\d+)/.exec(panelRule)?.[1];
    expect(panelZ).toBeDefined();
    expect(Number(overlayZ)).toBeLessThan(Number(panelZ));
  });

  it("makes panels opaque: solid hex gradient stops, no alpha, no blur", () => {
    const tokens = css("../styles/tokens.css");
    const theme = css("../styles/theme.css");
    expect(tokens).toMatch(/--panel-top:\s*#[0-9a-fA-F]{6}\s*;/);
    expect(tokens).toMatch(/--panel-bottom:\s*#[0-9a-fA-F]{6}\s*;/);
    const rule = /\.panel,[^{]*\{([^}]*)\}/.exec(theme)?.[1] ?? "";
    expect(rule).toMatch(/background:\s*linear-gradient\(180deg,\s*var\(--panel-top\),\s*var\(--panel-bottom\)\)/);
    expect(rule).not.toMatch(/opacity|backdrop-filter|rgba?\(|transparent/);
  });

  it("keeps every point of a thread between the card's right edge and the answer column's left edge", () => {
    render(<Scene />);
    const d = paths()[0]!.getAttribute("d")!;
    const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0);
    // Cards end at x=300; the answer column starts at x=700, so the gutter is [300, 700].
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(300);
      expect(x).toBeLessThanOrEqual(700);
    }
    expect(threadPath(rectOf(document.querySelector("[data-claim-id]")!), rectOf(document.querySelector("article")!), rectOf(document.body))).toBeTruthy();
  });
});

describe("ThreadOverlay per-frame recompute on resize and scroll (Req 13.9, 13.10)", () => {
  function stubFrames() {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => callbacks.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    return callbacks;
  }

  it.each(["resize", "scroll"])("redraws the thread to the moved card after a %s frame", (type) => {
    const frames = stubFrames();
    render(<Scene />);
    const before = paths()[0]!.getAttribute("d");
    document.querySelector("article")!.setAttribute("data-box", "0,300,300,80");
    // Nothing changes until the frame runs.
    window.dispatchEvent(new Event(type));
    expect(paths()[0]!.getAttribute("d")).toBe(before);
    frames.shift()!(0);
    // State updates from the frame callback need flushing.
    return vi.waitFor(() => expect(paths()[0]!.getAttribute("d")).not.toBe(before));
  });

  it("removes a thread whose card scrolls out of the viewport on the next frame", async () => {
    const frames = stubFrames();
    render(<Scene />);
    expect(paths()).toHaveLength(1);
    document.querySelector("article")!.setAttribute("data-box", `0,${window.innerHeight + 500},300,80`);
    window.dispatchEvent(new Event("scroll"));
    frames.shift()!(0);
    await vi.waitFor(() => expect(paths()).toHaveLength(0));
  });
});
