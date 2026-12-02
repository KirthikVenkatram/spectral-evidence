import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { classifySafely, COULD_NOT_CLASSIFY, drawerSort } from "./liveVerdict";

const drawerArb = fc.record({
  // Few distinct timestamps and names so ties occur often.
  collectedAt: fc
    .integer({ min: 0, max: 4 })
    .map((n) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString()),
  pod: fc.record({ name: fc.constantFrom("a", "b", "c", "pod-1", "pod-2") }),
});

describe("drawerSort", () => {
  // Feature: morgue-ui, Property 13: Drawer sort order is a valid total order by collection time, tie-broken by pod name
  // **Validates: Requirements 3.9**
  it("orders newest collectedAt first, ties broken by pod name ascending", () => {
    fc.assert(
      fc.property(fc.array(drawerArb, { maxLength: 30 }), (drawers) => {
        const sorted = [...drawers].sort(drawerSort);
        expect(sorted).toHaveLength(drawers.length);
        for (let i = 0; i + 1 < sorted.length; i++) {
          const a = sorted[i]!;
          const b = sorted[i + 1]!;
          const ta = Date.parse(a.collectedAt);
          const tb = Date.parse(b.collectedAt);
          expect(ta).toBeGreaterThanOrEqual(tb);
          if (ta === tb) expect(a.pod.name <= b.pod.name).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe("classifySafely", () => {
  it("returns UNKNOWN with 'could not be classified' when classify throws", () => {
    const result = classifySafely(null as unknown as EvidenceBundle);
    expect(result.verdict).toBe("UNKNOWN");
    expect(result.claims).toEqual([]);
    expect(result.cannotEstablish).toEqual([COULD_NOT_CLASSIFY]);
  });
});
