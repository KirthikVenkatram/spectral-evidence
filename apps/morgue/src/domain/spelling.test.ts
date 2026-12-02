import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SPELLING_BUDGET_MS, spellPath, verdictWord } from "./spelling";

const BOARD_WORDS = ["OOM", "PROBE", "IMAGE", "ROLLOUT", "DELETED", "UNKNOWN", "SILENT"];

const wordArb = fc.oneof(
  fc.constantFrom(...BOARD_WORDS),
  fc.stringMatching(/^[A-Z]{1,12}$/),
);

describe("spellPath", () => {
  // Feature: morgue-ui, Property 17: Planchette spelling completes within the time budget and visits the verdict's letters in order
  // **Validates: Requirements 8.3, 8.4**
  it("returns one step per character in order, with total delay within the budget", () => {
    fc.assert(
      fc.property(wordArb, (word) => {
        const steps = spellPath(word);
        expect(steps.map((s) => s.letter)).toEqual(Array.from(word));
        const total = steps.reduce((sum, s) => sum + s.delayMs, 0);
        expect(total).toBeLessThanOrEqual(SPELLING_BUDGET_MS);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: morgue-ui, Property 17: Planchette spelling completes within the time budget and visits the verdict's letters in order
  // **Validates: Requirements 8.3, 8.4**
  it("spells SILENT for any silent answer", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Z]{0,12}$/), (verdict) => {
        expect(verdictWord({ verdict, silent: true })).toBe("SILENT");
      }),
      { numRuns: 100 },
    );
  });
});
