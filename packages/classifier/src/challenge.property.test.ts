import { withoutEvidence } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { classify } from "./classify.js";
import type { Findings } from "./findings.js";
import {
  assertSomeNonEmptyClaims,
  classifierBundleArb,
  newClaimsTracker,
  trackClaims,
} from "./test-arbitraries.js";

const RANK: Record<string, number> = { hypothesis: 1, probable: 2, confirmed: 3 };

/** Claim_Rank per claim id; absent ids rank 0. */
function ranks(findings: Findings): Map<string, number> {
  const out = new Map<string, number>();
  for (const claim of findings.claims) {
    out.set(claim.id, Math.max(out.get(claim.id) ?? 0, RANK[claim.level] ?? 0));
  }
  return out;
}

describe("Evidence Challenge", () => {
  // Feature: classifier, Property 6: Evidence Challenge never raises certainty
  // **Validates: Requirements 15.1, 15.2**
  it("challenge never raises claim rank and introduces no claim ids", () => {
    const tracker = newClaimsTracker();
    fc.assert(
      fc.property(classifierBundleArb({ minEvidence: 1 }), fc.nat(), (bundle, n) => {
        const original = classify(bundle);
        trackClaims(tracker, original);
        const id = bundle.evidence[n % bundle.evidence.length]!.id;
        const challenged = withoutEvidence(bundle, id);
        expect(challenged.success).toBe(true);
        if (!challenged.success) return;

        const before = ranks(original);
        const after = ranks(classify(challenged.data));
        for (const [claimId, rank] of after) {
          expect(before.has(claimId), `new claim id ${claimId}`).toBe(true);
          expect(rank, `claim ${claimId} rose`).toBeLessThanOrEqual(before.get(claimId) ?? 0);
        }
      }),
      { numRuns: 200 },
    );
    assertSomeNonEmptyClaims(tracker);
  });
});
