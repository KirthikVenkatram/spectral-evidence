import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { splitByQuote } from "./quoteMark";

// Small alphabet with mixed case and whitespace so occurrences and near-misses are common.
const textArb = fc.stringMatching(/^[aAbB \t\n]{0,24}$/);
const quoteArb = fc.stringMatching(/^[aAbB \t\n]{1,6}$/);

const join = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

describe("splitByQuote", () => {
  // Feature: morgue-ui, Property 7: Quote marking is an exact, case-sensitive, first-occurrence split that reconstructs the content
  // **Validates: Requirements 7.3, 7.10**
  it("reconstructs content and marks at most one segment, for any content and quote", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (content, quote) => {
        const segs = splitByQuote(content, quote);
        expect(join(segs)).toBe(content);
        expect(segs.filter((s) => s.marked).length).toBeLessThanOrEqual(1);
      }),
      { numRuns: 200 },
    );
  });

  it("marks exactly the quote at its first occurrence when it occurs verbatim", () => {
    fc.assert(
      fc.property(textArb, quoteArb, textArb, (pre, quote, post) => {
        const content = pre + quote + post;
        const first = content.indexOf(quote);
        const segs = splitByQuote(content, quote);
        const marked = segs.filter((s) => s.marked);
        expect(marked).toHaveLength(1);
        expect(marked[0]!.text).toBe(quote);
        const before = segs.slice(0, segs.findIndex((s) => s.marked));
        expect(join(before)).toBe(content.slice(0, first));
      }),
      { numRuns: 200 },
    );
  });

  it("marks nothing when the quote is absent, including case or whitespace changes", () => {
    fc.assert(
      fc.property(
        textArb,
        quoteArb,
        textArb,
        fc.constantFrom("upper", "lower", "space", "unrelated"),
        (pre, quote, post, change) => {
          const content = pre + quote + post;
          const altered =
            change === "upper"
              ? quote.toUpperCase()
              : change === "lower"
                ? quote.toLowerCase()
                : change === "space"
                  ? quote + " "
                  : quote + "Z";
          fc.pre(!content.includes(altered));
          const segs = splitByQuote(content, altered);
          expect(segs.some((s) => s.marked)).toBe(false);
          expect(join(segs)).toBe(content);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("marks nothing for an empty quote", () => {
    expect(splitByQuote("abc", "").some((s) => s.marked)).toBe(false);
  });
});
