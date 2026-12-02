import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { AnswerIndex, PrecomputedAnswer } from "@spectral/schema";
import { validBundleArb } from "@spectral/schema/testing";
import { burn, initChallenge, selectDisplayedAnswer } from "./challenge";

const BUNDLE_IDS = ["bundle-a", "bundle-b"] as const;
const QUESTIONS = ["Why did it die?", "What changed?"] as const;

interface Cell {
  n: number;
  bundleId: string;
  question: string;
  removedEvidenceId: string | null;
}

// Feature: morgue-ui, Property 5: Exact-single-burn selects the matching precomputed variant, and nothing else does
// **Validates: Requirements 9.4, 9.5**
describe("selectDisplayedAnswer", () => {
  it("returns precomputed iff zero/one burns match a loaded index entry, else rulesOnly", () => {
    const scenario = validBundleArb({ minEvidence: 2 }).chain((bundle) => {
      const ids = bundle.evidence.map((e) => e.id);
      const removedOptions: (string | null)[] = [null, ...ids];
      // Every (bundle, question, removed) combination around the burned IDs.
      const grid: Cell[] = [];
      for (const bundleId of BUNDLE_IDS)
        for (const question of QUESTIONS)
          for (const removedEvidenceId of removedOptions)
            grid.push({ n: grid.length, bundleId, question, removedEvidenceId });
      return fc.record({
        bundle: fc.constant(bundle),
        burns: fc.subarray(ids, { maxLength: Math.min(3, ids.length) }),
        bundleId: fc.constantFrom(...BUNDLE_IDS),
        question: fc.constantFrom(...QUESTIONS),
        cells: fc.subarray(grid),
        loaded: fc.array(fc.boolean(), { minLength: grid.length, maxLength: grid.length }),
      });
    });

    let precomputedSeen = 0;
    let multiBurnSeen = 0;

    fc.assert(
      fc.property(scenario, ({ bundle, burns, bundleId, question, cells, loaded }) => {
        let state = initChallenge(bundle);
        for (const id of burns) state = burn(state, id);

        const index: AnswerIndex = cells.map((c) => ({
          file: `file-${c.n}.json`,
          bundleId: c.bundleId,
          question: c.question,
          removedEvidenceId: c.removedEvidenceId,
          verdict: "PROBABLE",
          silent: false,
        }));
        const stub = (file: string): PrecomputedAnswer | undefined => {
          const cell = cells.find((c) => `file-${c.n}.json` === file);
          if (!cell || !loaded[cell.n]) return undefined;
          return {
            bundleId: cell.bundleId,
            question: cell.question,
            removedEvidenceId: cell.removedEvidenceId,
          } as unknown as PrecomputedAnswer;
        };

        const displayed = selectDisplayedAnswer(state, question, bundleId, index, stub);

        const removed = state.burnedIds[0] ?? null;
        const expectPrecomputed =
          state.burnedIds.length <= 1 &&
          cells.some(
            (c) =>
              c.bundleId === bundleId &&
              c.question === question &&
              c.removedEvidenceId === removed &&
              loaded[c.n] === true,
          );

        if (state.burnedIds.length >= 2) multiBurnSeen++;
        if (expectPrecomputed) precomputedSeen++;

        expect(displayed.kind).toBe(expectPrecomputed ? "precomputed" : "rulesOnly");
        if (state.burnedIds.length >= 2) expect(displayed.kind).toBe("rulesOnly");
        if (displayed.kind === "precomputed") {
          expect(displayed.answer.bundleId).toBe(bundleId);
          expect(displayed.answer.question).toBe(question);
          expect(displayed.answer.removedEvidenceId).toBe(removed);
        }
      }),
      { numRuns: 200 },
    );

    // The generator must exercise both outcomes, including multi-burn states.
    expect(precomputedSeen).toBeGreaterThan(0);
    expect(multiBurnSeen).toBeGreaterThan(0);
  });
});
