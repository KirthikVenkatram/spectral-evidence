// @vitest-environment node
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { capturedBundles } from "../testing/fixtures.js";
import { timelineEvents } from "./timeline.js";

const bundles = capturedBundles();

/** Content for one item: the original, a mutation of it, or arbitrary text or JSON. */
function contentArb(original: string): fc.Arbitrary<string> {
  const mutated = fc
    .tuple(fc.nat({ max: original.length }), fc.nat({ max: 12 }))
    .map(([at, len]) => original.slice(0, at) + original.slice(at + len));
  return fc.oneof(fc.constant(original), mutated, fc.string(), fc.json());
}

const bundleArb: fc.Arbitrary<EvidenceBundle> = fc.integer({ min: 0, max: bundles.length - 1 }).chain((i) => {
  const base = bundles[i] as EvidenceBundle;
  return fc.tuple(...base.evidence.map((e) => contentArb(e.content))).map((contents) => ({
    ...base,
    evidence: base.evidence.map((e, k) => ({ ...e, content: contents[k] as string })),
  }));
});

describe("timelineEvents properties", () => {
  // Feature: morgue-ui-redesign, Property 1: Timeline events are quoted verbatim from existing evidence
  // **Validates: Requirements 4.3, 4.6, 14.4**
  it("cites an existing evidence ID and a quote that occurs verbatim in that item", () => {
    fc.assert(
      fc.property(bundleArb, (bundle) => {
        for (const event of timelineEvents(bundle)) {
          const item = bundle.evidence.find((e) => e.id === event.evidenceId);
          if (!item) return false;
          if (event.quote === "" || !item.content.includes(event.quote)) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: morgue-ui-redesign, Property 2: The timeline never fails on malformed content
  // **Validates: Requirements 4.6, 4.8**
  it("returns a time-ordered array and never throws for any content", () => {
    fc.assert(
      fc.property(bundleArb, (bundle) => {
        const events = timelineEvents(bundle);
        expect(Array.isArray(events)).toBe(true);
        for (let i = 1; i < events.length; i++) {
          const prev = events[i - 1] as { at: string };
          const cur = events[i] as { at: string };
          expect(Date.parse(cur.at)).toBeGreaterThanOrEqual(Date.parse(prev.at));
        }
      }),
      { numRuns: 200 },
    );
  });
});
