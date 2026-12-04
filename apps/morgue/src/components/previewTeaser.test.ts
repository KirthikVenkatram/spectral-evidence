import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TEASER_HOP_EASE, TEASER_HOP_MS, TEASER_STEP_MS, buildTeaser } from "./previewTeaser.js";

// Feature: morgue-ui-seance-restyle, task 9.3. **Validates: Requirements 15.7, 17.1, 17.2**
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const home = { x: 150, y: 39 };
const stopsFor = (word: string) => Array.from(word).map((ch, i) => ({ ch, x: 10 + i * 7, y: 20 + (i % 2) * 20 }));
const word = fc.array(fc.constantFrom(...ALPHA), { minLength: 1, maxLength: 9 }).map((a) => a.join(""));

describe("buildTeaser", () => {
  it("lands on each step 600ms after its 900ms slot starts and uses the hop easing", () => {
    const plan = buildTeaser(stopsFor("ABC"), home);
    expect(plan.landMs).toEqual([TEASER_HOP_MS, TEASER_STEP_MS + TEASER_HOP_MS, 2 * TEASER_STEP_MS + TEASER_HOP_MS]);
    expect(plan.css).toContain(TEASER_HOP_EASE);
  });
  it("animates only transform and opacity", () => {
    const plan = buildTeaser(stopsFor("OOM"), home);
    const props = Array.from(plan.css.split("\n").filter((l) => !l.startsWith(".home")).join("\n").matchAll(/([a-z-]+):/g)).map((m) => m[1]);
    for (const p of props) expect(["transform", "opacity", "animation-timing-function"]).toContain(p);
  });
  it("property: the loop outlasts the spelling, lands in order and lights every distinct letter once", () => {
    fc.assert(
      fc.property(word, (w) => {
        const plan = buildTeaser(stopsFor(w), home);
        expect(plan.cycleMs).toBeGreaterThan(plan.landMs[plan.landMs.length - 1]! + TEASER_STEP_MS);
        expect([...plan.landMs].sort((a, b) => a - b)).toEqual(plan.landMs);
        expect(new Set(plan.litAt.keys())).toEqual(new Set(w));
        for (const [ch, t] of plan.litAt) expect(t).toBe(plan.landMs[w.indexOf(ch)]);
        const keyframes = plan.css.match(/@keyframes preview-cover-[A-Z]/g) ?? [];
        expect(keyframes).toHaveLength(new Set(w).size);
        for (const m of plan.css.matchAll(/(\d+(?:\.\d+)?)%\{/g)) {
          expect(Number(m[1])).toBeGreaterThanOrEqual(0);
          expect(Number(m[1])).toBeLessThanOrEqual(100);
        }
      }),
    );
  });
});
