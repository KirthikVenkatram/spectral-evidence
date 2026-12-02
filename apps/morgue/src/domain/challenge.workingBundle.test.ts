import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validBundleArb } from "@spectral/schema/testing";
import { burn, initChallenge } from "./challenge";

// Feature: morgue-ui, Property 2: Working bundle is the original minus exactly the burned items
// **Validates: Requirements 9.19**
describe("challenge working bundle", () => {
  it("equals the original evidence minus the burned IDs, with no other ID changed", () => {
    const arb = validBundleArb({ minEvidence: 1 }).chain((bundle) =>
      fc.record({
        bundle: fc.constant(bundle),
        burns: fc.shuffledSubarray(
          bundle.evidence.map((e) => e.id),
          { minLength: 0 },
        ),
      }),
    );
    fc.assert(
      fc.property(arb, ({ bundle, burns }) => {
        const originalIds = bundle.evidence.map((e) => e.id);
        let state = initChallenge(bundle);
        for (const id of burns) {
          state = burn(state, id);
          expect(state.lastIssue).toBeNull();
        }
        const burned = new Set(burns);
        const expected = originalIds.filter((id) => !burned.has(id));
        expect(state.burnedIds).toEqual(burns);
        expect(state.workingBundle.evidence.map((e) => e.id)).toEqual(expected);
        // The original bundle is untouched.
        expect(state.bundle.evidence.map((e) => e.id)).toEqual(originalIds);
      }),
      { numRuns: 100 },
    );
  });
});
