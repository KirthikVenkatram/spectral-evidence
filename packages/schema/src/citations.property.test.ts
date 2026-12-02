import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Claim } from "./answer.js";
import { validBundleArb } from "./arbitraries.js";
import { validateCitations, withoutEvidence } from "./index.js";

const RUNS = { numRuns: 100 };

function claimOf(evidenceId: string, quote: string): Claim {
  return { id: "c1", text: "t", level: "hypothesis", citations: [{ evidenceId, quote }] } as Claim;
}

/** A bundle with a chosen non-empty-content item and a non-empty substring of it. */
const withSubstringArb = validBundleArb({ minEvidence: 1 })
  .map((b) => ({ b, items: b.evidence.filter((e) => e.content.length > 0) }))
  .filter(({ items }) => items.length > 0)
  .chain(({ b, items }) =>
    fc.tuple(fc.constantFrom(...items), fc.nat(), fc.nat()).map(([item, x, y]) => {
      const chars = item.content;
      const start = x % chars.length;
      const end = start + 1 + (y % (chars.length - start));
      return { b, item, quote: chars.slice(start, end) };
    }),
  );

describe("validateCitations properties", () => {
  /** **Validates: Requirements 3.11** */
  it("A: any non-empty substring of an item's content is accepted", () => {
    fc.assert(
      fc.property(withSubstringArb, ({ b, item, quote }) => {
        expect(quote.length).toBeGreaterThan(0);
        expect(validateCitations(b, [claimOf(item.id, quote)])).toEqual({ ok: true });
      }),
      RUNS,
    );
  });

  /** **Validates: Requirements 3.12** */
  it("B: withoutEvidence on a cited item yields unknown_evidence for that citation", () => {
    fc.assert(
      fc.property(withSubstringArb, ({ b, item, quote }) => {
        const r = withoutEvidence(b, item.id);
        if (!r.success) throw new Error("expected success");
        const result = validateCitations(r.data, [claimOf(item.id, quote)]);
        expect(result).toEqual({
          ok: false,
          issues: [{ claimId: "c1", citationIndex: 0, evidenceId: item.id, reason: "unknown_evidence" }],
        });
      }),
      RUNS,
    );
  });

  /** **Validates: Requirements 17.9** */
  it("C: appending one character to a valid quote yields quote_not_found", () => {
    fc.assert(
      fc.property(withSubstringArb, fc.string({ minLength: 1, maxLength: 1 }), ({ b, item }, ch) => {
        // The full content is a valid quote; content + ch is longer than content, so it cannot be a substring.
        expect(validateCitations(b, [claimOf(item.id, item.content)])).toEqual({ ok: true });
        const extended = item.content + ch;
        expect(item.content.includes(extended)).toBe(false);
        const result = validateCitations(b, [claimOf(item.id, extended)]);
        expect(result).toEqual({
          ok: false,
          issues: [{ claimId: "c1", citationIndex: 0, evidenceId: item.id, reason: "quote_not_found" }],
        });
      }),
      RUNS,
    );
  });
});
