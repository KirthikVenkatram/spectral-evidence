import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { AnswerIndex } from "@spectral/schema";
import { presetQuestions } from "./presetQuestions";

// Small pools so bundle matches, duplicates and removed entries occur often.
const bundleIdArb = fc.constantFrom("b1", "b2", "b3");
const entryArb = fc.record({
  file: fc.string({ minLength: 1, maxLength: 8 }),
  bundleId: bundleIdArb,
  question: fc.constantFrom("q1", "q2", "q3", "q4", "q5"),
  removedEvidenceId: fc.option(fc.constantFrom("E001", "E002", "E003"), { nil: null }),
  verdict: fc.constantFrom("confirmed", "probable", "hypothesis"),
  silent: fc.boolean(),
});
const indexArb = fc.array(entryArb, { maxLength: 40 }) as fc.Arbitrary<AnswerIndex>;

describe("presetQuestions", () => {
  // Feature: morgue-ui, Property 11: Preset questions are exactly the distinct, bundle-matching, non-removed questions from the index
  // **Validates: Requirements 5.2**
  it("equals distinct matching, non-removed questions in first-seen order", () => {
    fc.assert(
      fc.property(indexArb, bundleIdArb, (index, bundleId) => {
        const result = presetQuestions(index, bundleId);

        const expected: string[] = [];
        for (const e of index) {
          if (e.bundleId === bundleId && e.removedEvidenceId === null && !expected.includes(e.question)) {
            expected.push(e.question);
          }
        }
        expect(result).toEqual(expected);
        expect(new Set(result).size).toBe(result.length);

        // No question that only appears under other bundles or removed entries.
        const allowed = new Set(
          index.filter((e) => e.bundleId === bundleId && e.removedEvidenceId === null).map((e) => e.question),
        );
        for (const q of result) expect(allowed.has(q)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it("returns an empty list for an unknown bundle", () => {
    expect(presetQuestions([], "nope")).toEqual([]);
  });
});
