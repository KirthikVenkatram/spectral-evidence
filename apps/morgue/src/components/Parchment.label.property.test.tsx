import { cleanup, render } from "@testing-library/react";
import type { Claim, PrecomputedAnswer } from "@spectral/schema";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { Parchment } from "./Parchment.js";
import { fromFindings, fromPrecomputed } from "./answerView.js";

afterEach(cleanup);

const idArb = fc.integer({ min: 1, max: 30 }).map((n) => `E${String(n).padStart(3, "0")}`);
const claimArb = fc
  .record({
    n: fc.integer({ min: 1, max: 9 }),
    level: fc.constantFrom("confirmed", "probable", "hypothesis"),
    ids: fc.uniqueArray(idArb, { minLength: 1, maxLength: 3 }),
  })
  .map(
    ({ n, level, ids }) =>
      ({
        id: `C${n}`,
        text: "A synthetic claim",
        level,
        citations: ids.map((evidenceId) => ({ evidenceId, quote: "q" })),
      }) as unknown as Claim,
  );
const claimsArb = fc.array(claimArb, { maxLength: 4 }).map((cs) => cs.map((c, i) => ({ ...c, id: `C${i + 1}` })));
const missingArb = fc.array(fc.string({ minLength: 1, maxLength: 12 }), { maxLength: 3 });

function makePre(claims: Claim[], cannotEstablish: string[], silent: boolean): PrecomputedAnswer {
  return {
    bundleId: "b",
    question: "q",
    removedEvidenceId: null,
    answer: { verdict: "v", claims: silent ? [] : claims, cannotEstablish, silent },
    provenance: {
      model: "synthetic-model",
      providerHost: "llm.example.test",
      timestamp: "2026-01-01T00:00:00.000Z",
      attempts: 1,
      levelCapChanged: false,
      promptTrimmed: false,
      trimmedEvidenceIds: [],
      failureReasons: [],
      quotesSnapped: 0,
    },
  } as unknown as PrecomputedAnswer;
}

function labels(container: HTMLElement) {
  const text = container.textContent ?? "";
  return {
    rules: container.querySelectorAll(".parchment__rules-only").length,
    classifierLine: text.includes("Built by the classifier"),
    precomputed: text.includes("pre-computed and validated"),
    rulesOnlyText: (text.match(/rules only/gi) ?? []).length,
  };
}

describe("Parchment source label", () => {
  // Feature: morgue-ui-redesign, Property 3: Exactly one source label
  // **Validates: Requirements 9.1, 9.5, 14.5**
  it("shows the Rules_Only_Label or the pre-computed provenance, never both", () => {
    fc.assert(
      fc.property(claimsArb, missingArb, fc.boolean(), fc.boolean(), (claims, missing, silent, fromRules) => {
        cleanup();
        const answer = fromRules
          ? fromFindings({ verdict: "v", claims, cannotEstablish: missing })
          : fromPrecomputed(makePre(claims, missing, silent));
        const { container } = render(<Parchment answer={answer} />);
        const l = labels(container);
        if (fromRules) {
          expect(l.rules).toBe(1);
          expect(l.rulesOnlyText).toBe(1);
          expect(l.precomputed).toBe(false);
        } else {
          expect(l.rules).toBe(0);
          expect(l.rulesOnlyText).toBe(0);
          expect(l.classifierLine).toBe(false);
          expect(l.precomputed).toBe(true);
        }
      }),
    );
  });
});
