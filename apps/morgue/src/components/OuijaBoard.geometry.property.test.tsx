import { cleanup, render, screen, waitFor } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPELLING_BUDGET_MS, spellPath } from "../domain/spelling.js";
import { clearMatchMedia } from "../testing/motion.js";
import { DIAL_CENTER, DIAL_RADIUS, OuijaBoard, buildLayout, lensMove } from "./OuijaBoard.js";

// Record the options of every lens move. The mock finishes each move at once.
const moves = vi.hoisted(() => ({ calls: [] as Array<{ duration?: number; type?: string }> }));
vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  return {
    ...actual,
    animate: (value: { set: (v: number) => void }, target: number, options: { duration?: number; type?: string }) => {
      moves.calls.push(options);
      value.set(target);
      return { finished: Promise.resolve(), stop: () => {} };
    },
  };
});

beforeEach(() => {
  moves.calls.length = 0;
  clearMatchMedia();
});
afterEach(cleanup);

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Clockwise angle of a point from the top of the dial, in [0, 2π). */
function angleOf(p: { x: number; y: number }): number {
  const a = Math.atan2(p.x - DIAL_CENTER.x, -(p.y - DIAL_CENTER.y));
  return a < 0 ? a + 2 * Math.PI : a;
}

describe("Dial geometry", () => {
  const layout = buildLayout();

  // Feature: morgue-ui-redesign, Property 4: Dial letters sit on one circle, in order
  // **Validates: Requirements 7.3, 14.6**
  it("places 26 distinct letters on one circle of radius 140", () => {
    expect(layout.size).toBe(26);
    expect([...layout.keys()].join("")).toBe(LETTERS);
    fc.assert(
      fc.property(fc.constantFrom(...LETTERS.split("")), (ch) => {
        const p = layout.get(ch)!;
        expect(Math.hypot(p.x - DIAL_CENTER.x, p.y - DIAL_CENTER.y)).toBeCloseTo(DIAL_RADIUS, 6);
      }),
    );
    const keys = new Set([...layout.values()].map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`));
    expect(keys.size).toBe(26);
  });

  it("starts with A at the top and runs clockwise in alphabet order", () => {
    const a = layout.get("A")!;
    expect(a.x).toBeCloseTo(DIAL_CENTER.x, 6);
    expect(a.y).toBeCloseTo(DIAL_CENTER.y - DIAL_RADIUS, 6);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 25 }), fc.integer({ min: 0, max: 25 }), (i, j) => {
        fc.pre(i < j);
        expect(angleOf(layout.get(LETTERS[i]!)!)).toBeLessThan(angleOf(layout.get(LETTERS[j]!)!));
      }),
    );
    // N is opposite A, M and N are neighbours.
    expect(layout.get("N")!.y).toBeCloseTo(DIAL_CENTER.y + DIAL_RADIUS, 6);
    expect(angleOf(layout.get("N")!) - angleOf(layout.get("M")!)).toBeCloseTo((2 * Math.PI) / 26, 6);
  });
});

describe("Dial spelling budget", () => {
  const wordArb = fc.string({ unit: fc.constantFrom(...LETTERS.split("")), minLength: 1, maxLength: 12 });

  // Feature: morgue-ui-redesign, Property 5: Spelling stays within the budget
  // **Validates: Requirements 7.4**
  it("never plans more than 2000 ms of lens travel for any word", () => {
    fc.assert(
      fc.property(wordArb, (word) => {
        const total = spellPath(word).reduce((sum, s) => sum + s.delayMs, 0);
        expect(total).toBeLessThanOrEqual(SPELLING_BUDGET_MS);
      }),
    );
  });

  // The board paces itself at 720ms per letter (Req 16.4) and does not use the domain budget.
  it("uses one duration-based 720ms spring per letter", async () => {
    const shortWord = fc.string({ unit: fc.constantFrom(...LETTERS.split("")), minLength: 1, maxLength: 2 });
    await fc.assert(
      fc.asyncProperty(shortWord, async (word) => {
        cleanup();
        moves.calls.length = 0;
        render(<OuijaBoard verdictWord={word} askCount={1} />);
        await waitFor(() => expect(screen.getByTestId("ouija-text").textContent).toBe(word), { timeout: 5000 });
        // Two values (x and y) move per letter.
        const perLetter = moves.calls.filter((_, i) => i % 2 === 0);
        expect(perLetter).toHaveLength(word.length);
        for (const c of moves.calls) expect(c.type).toBe("spring");
        for (const c of perLetter) expect(c.duration).toBeCloseTo(0.72, 6);
      }),
      { numRuns: 3 },
    );
  }, 30000);

  it("builds the spring options from the per-letter delay", () => {
    expect(lensMove(300)).toEqual({ type: "spring", duration: 0.3, bounce: 0.25 });
  });
});
