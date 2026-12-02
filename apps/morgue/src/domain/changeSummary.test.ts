import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Claim } from "@spectral/schema";
import { diffAnswers, type AnswerView } from "./changeSummary";

const levelArb = fc.constantFrom("confirmed", "probable", "hypothesis");
const idArb = fc.constantFrom("C1", "C2", "C3", "C4", "C5", "C6");
const verdictArb = fc.constantFrom("OOM_KILLED", "IMAGE_PULL", "PROBE_FAILURE", "UNKNOWN");
const entryArb = fc.constantFrom("logs", "events", "previous logs", "node", "metrics");

// diffAnswers reads only id and level from a claim.
const claimsArb = fc
  .uniqueArray(fc.record({ id: idArb, level: levelArb }), {
    selector: (c) => c.id,
    maxLength: 6,
  })
  .map((cs) => cs as unknown as Claim[]);

const answerArb: fc.Arbitrary<AnswerView> = fc.record({
  verdict: verdictArb,
  claims: claimsArb,
  cannotEstablish: fc.uniqueArray(entryArb, { maxLength: 5 }),
});

describe("diffAnswers", () => {
  // Feature: morgue-ui, Property 6: Change summary lines match the before/after answers exactly, and are empty for identical answers
  // Clarification: unchanged claims (same id, same level) produce no line, so claim lines
  // are emitted only for before-claims whose level changed or that were removed.
  // **Validates: Requirements 9.6, 9.7, 9.8, 9.9**
  it("emits exactly the expected claim, verdict and cannotEstablish lines", () => {
    fc.assert(
      fc.property(answerArb, answerArb, (before, after) => {
        const lines = diffAnswers(before, after);
        const afterById = new Map(after.claims.map((c) => [c.id, c]));

        const expectedClaim: string[] = [];
        for (const c of before.claims) {
          const next = afterById.get(c.id);
          if (next === undefined) expectedClaim.push(`${c.id}: ${c.level} -> removed`);
          else if (next.level !== c.level) expectedClaim.push(`${c.id}: ${c.level} -> ${next.level}`);
        }
        expect(lines.filter((l) => l.kind === "claim").map((l) => l.text)).toEqual(expectedClaim);

        const expectedVerdict =
          before.verdict !== after.verdict ? [`verdict: ${before.verdict} -> ${after.verdict}`] : [];
        expect(lines.filter((l) => l.kind === "verdict").map((l) => l.text)).toEqual(expectedVerdict);

        const had = new Set(before.cannotEstablish);
        const expectedCe = after.cannotEstablish.filter((e) => !had.has(e));
        expect(lines.filter((l) => l.kind === "cannotEstablish").map((l) => l.text)).toEqual(
          expectedCe,
        );

        expect(lines).toHaveLength(expectedClaim.length + expectedVerdict.length + expectedCe.length);
      }),
      { numRuns: 100 },
    );
  });

  it("returns [] for identical answers", () => {
    fc.assert(
      fc.property(answerArb, (a) => {
        expect(diffAnswers(a, { ...a, claims: [...a.claims], cannotEstablish: [...a.cannotEstablish] })).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });
});
