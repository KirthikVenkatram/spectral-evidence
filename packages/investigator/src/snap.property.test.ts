import fc from "fast-check";
import type { Claim, EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { snapClaims, snapQuote } from "./snap.js";

// Feature: investigator, Property 14: Snapping only produces true substrings and never changes a matching quote

const collapse = (s: string): string => s.replace(/\s+/g, " ");

const wordArb = fc.stringMatching(/^[A-Za-z0-9":,{}._-]{1,8}$/);
const gapArb = fc.constantFrom(" ", "  ", "\n", "\n    ", "\t", " \n ", "\r\n  ");

/** Words joined by varied whitespace, plus a second rendering of a contiguous word range with other gaps. */
const scenarioArb = fc
  .tuple(fc.array(wordArb, { minLength: 1, maxLength: 12 }), fc.array(gapArb, { minLength: 12, maxLength: 12 }))
  .chain(([words, gaps]) =>
    fc
      .tuple(
        fc.integer({ min: 0, max: words.length - 1 }),
        fc.integer({ min: 0, max: words.length - 1 }),
        fc.array(gapArb, { minLength: 12, maxLength: 12 }),
      )
      .map(([a, b, otherGaps]) => {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const content = words.map((w, i) => (i < words.length - 1 ? w + gaps[i] : w)).join("");
        const quote = words
          .slice(lo, hi + 1)
          .map((w, i, arr) => (i < arr.length - 1 ? w + otherGaps[i] : w))
          .join("");
        return { content, quote };
      }),
  );

describe("Property 14: quote snapping", () => {
  it("only ever produces a true substring whose collapsed form equals the collapsed quote", () => {
    fc.assert(
      fc.property(scenarioArb, ({ content, quote }) => {
        const snapped = snapQuote(content, quote);
        if (snapped !== undefined) {
          expect(content.includes(snapped)).toBe(true);
          expect(collapse(snapped)).toBe(collapse(quote));
          expect(content.includes(quote)).toBe(false);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("also holds for arbitrary strings that share no structure", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), fc.string({ maxLength: 40 }), (content, quote) => {
        const snapped = snapQuote(content, quote);
        if (snapped !== undefined) {
          expect(content.includes(snapped)).toBe(true);
          expect(collapse(snapped)).toBe(collapse(quote));
        }
      }),
      { numRuns: 300 },
    );
  });

  it("never changes a quote that already matches verbatim", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), fc.nat(), fc.nat(), (content, x, y) => {
        const a = x % (content.length + 1);
        const b = y % (content.length + 1);
        const quote = content.slice(Math.min(a, b), Math.max(a, b));
        expect(snapQuote(content, quote)).toBeUndefined();

        const bundle = { evidence: [{ id: "E001", kind: "event", content }] } as unknown as EvidenceBundle;
        const claim: Claim = {
          id: "a1",
          level: "hypothesis",
          text: "t",
          citations: [{ evidenceId: "E001", quote: quote === "" ? "x" : quote }],
        };
        if (quote !== "" && content.includes(quote)) {
          const out = snapClaims(bundle, [claim]);
          expect(out.snapped).toBe(0);
          expect(out.claims).toEqual([claim]);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("recovers the original span when the whitespace-collapsed match is unique", () => {
    fc.assert(
      fc.property(scenarioArb, ({ content, quote }) => {
        fc.pre(!content.includes(quote));
        const view = collapse(content);
        const wanted = collapse(quote);
        const first = view.indexOf(wanted);
        fc.pre(first !== -1 && view.indexOf(wanted, first + 1) === -1);
        const snapped = snapQuote(content, quote);
        expect(snapped).toBeDefined();
        expect(content.includes(snapped!)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});
