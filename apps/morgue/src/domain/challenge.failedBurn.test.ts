import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validBundleArb } from "@spectral/schema/testing";
import { burn, initChallenge } from "./challenge";

// Feature: morgue-ui, Property 3: withoutEvidence failure leaves the challenge state unchanged except for the issue message
// **Validates: Requirements 9.13**
describe("challenge failed burn", () => {
  it("leaves burnedIds and workingBundle unchanged and sets a non-empty lastIssue for an ID not in the working bundle", () => {
    const arb = validBundleArb({ minEvidence: 1 }).chain((bundle) =>
      fc.record({
        bundle: fc.constant(bundle),
        priorBurns: fc.shuffledSubarray(
          bundle.evidence.map((e) => e.id),
          { minLength: 0, maxLength: Math.max(0, bundle.evidence.length - 1) },
        ),
        missingId: fc.string({ minLength: 1, maxLength: 20 }),
        useBurned: fc.boolean(),
      }),
    );
    fc.assert(
      fc.property(arb, ({ bundle, priorBurns, missingId, useBurned }) => {
        let state = initChallenge(bundle);
        for (const id of priorBurns) state = burn(state, id);

        const present = new Set(state.workingBundle.evidence.map((e) => e.id));
        // Either an already-burned ID or an arbitrary ID absent from the working bundle.
        const target = useBurned && priorBurns.length > 0 ? priorBurns[0]! : missingId;
        fc.pre(!present.has(target));

        const next = burn(state, target);

        expect(next.burnedIds).toEqual(state.burnedIds);
        expect(next.workingBundle).toBe(state.workingBundle);
        expect(next.bundle).toBe(state.bundle);
        expect(typeof next.lastIssue).toBe("string");
        expect(next.lastIssue!.length).toBeGreaterThan(0);
      }),
      { numRuns: 100 },
    );
  });
});
