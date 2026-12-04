import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearMatchMedia } from "../testing/motion.js";
import { GUTTER_PX, ThreadOverlay, laneOffset, threadPath } from "./ThreadOverlay.js";

// Three columns of 300px with 20px gutters, 700px tall, inside a 940px wide wrapper:
// evidence 0..300, dial 320..620, answer 640..940.
const COLS = { evidence: [0, 300], dial: [320, 620], answer: [640, 940] } as const;
const originalRect = Element.prototype.getBoundingClientRect;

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
});
afterEach(() => {
  cleanup();
  Element.prototype.getBoundingClientRect = originalRect;
});

function numbers(d: string): number[] {
  return (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

describe("thread route through the gutters", () => {
  it("goes left, up, across the top gap, down the left gutter, then into the evidence panel edge", () => {
    const d = threadPath(
      { left: 640, top: 200, width: 280, height: 100 } as DOMRect,
      { right: 280, top: 100, height: 80 } as DOMRect,
      { left: 0, top: 0 } as DOMRect,
      { rightGutterX: 630, topY: -10, leftGutterX: 310, endX: 300, endY: 140 },
    );
    expect(d.startsWith("M 640 250 ")).toBe(true);
    expect(d.endsWith(" L 300 140")).toBe(true);
    const pts = numbers(d);
    // Every point is (x, y) in a gutter, in the top gap or on the start/end port.
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      const inRightGutter = x >= 620 && x <= 640;
      const inLeftGutter = x >= 300 && x <= 320;
      const inTopGap = y <= 0;
      expect(inRightGutter || inLeftGutter || inTopGap, `(${x}, ${y})`).toBe(true);
    }
  });

  it("spreads parallel threads inside the gutter", () => {
    const lanes = [0, 1, 2, 3].map((i) => laneOffset(i, 4));
    expect(new Set(lanes).size).toBe(4);
    for (const l of lanes) expect(Math.abs(l)).toBeLessThan(GUTTER_PX / 2);
  });

  it("routes a rendered thread around the panels: right gutter, top gap, left gutter", () => {
    render(
      <div data-box="0,0,940,700">
        <section className="evidence-board" data-box={`${COLS.evidence[0]},0,300,700`}>
          <article data-evidence-id="E001" data-cited="true" data-box="16,100,268,80" />
        </section>
        <section className="dial-col" data-box={`${COLS.dial[0]},0,300,700`} />
        <div className="answer-col" data-box={`${COLS.answer[0]},0,300,700`}>
          <div data-claim-id="C1" data-box="656,200,268,100" />
        </div>
        <ThreadOverlay claimId="C1" evidenceIds={["E001"]} />
      </div>,
    );
    const path = document.querySelector<SVGPathElement>("path.thread-overlay__path")!;
    const d = path.getAttribute("d")!;
    const pts = numbers(d);
    expect(pts.slice(0, 2)).toEqual([640, 250]);
    expect(pts.slice(-2)).toEqual([300, 140]);
    // It reaches the strip above the columns, and never enters a panel's interior.
    expect(Math.min(...pts.filter((_, i) => i % 2 === 1))).toBeLessThan(0);
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      const insidePanel = y > 0 && ((x > 0 && x < 300) || (x > 320 && x < 620) || (x > 640 && x < 940));
      expect(insidePanel, `(${x}, ${y})`).toBe(false);
    }
    // End dots: claim port and the evidence panel edge.
    const dots = Array.from(document.querySelectorAll("circle.thread-overlay__dot")).map((c) => [
      Number(c.getAttribute("cx")),
      Number(c.getAttribute("cy")),
    ]);
    expect(dots).toContainEqual([300, 140]);
    expect(dots).toContainEqual([640, 250]);
  });
});
