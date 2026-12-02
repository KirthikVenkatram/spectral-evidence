import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validBundleArb } from "@spectral/schema/testing";
import { burn, initChallenge, restoreAll } from "./challenge";

// Feature: morgue-ui, Property 4: Restoring returns the challenge state to its initial value
// **Validates: Requirements 9.10, 9.11, 9.12**
describe("challenge restore", () => {
  it("restoreAll after any burn sequence equals initChallenge(bundle)", () => {
    const arb = validBundleArb({ minEvidence: 1 }).chain((bundle) =>
      fc.record({
        bundle: fc.constant(bundle),
        burns: fc.array(
          fc.oneof(
            fc.constantFrom(...bundle.evidence.map((e) => e.id)),
            fc.constant("E-unknown"),
          ),
          { maxLength: 12 },
        ),
      }),
    );
    fc.assert(
      fc.property(arb, ({ bundle, burns }) => {
        let state = initChallenge(bundle);
        for (const id of burns) state = burn(state, id);
        const restored = restoreAll(state);
        expect(restored.burnedIds).toEqual([]);
        expect(restored.workingBundle).toEqual(bundle);
        expect(restored.lastIssue).toBeNull();
        expect(restored).toEqual(initChallenge(bundle));
      }),
      { numRuns: 100 },
    );
  });
});
