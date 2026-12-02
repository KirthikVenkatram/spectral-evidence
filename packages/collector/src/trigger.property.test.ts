import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { selectTrigger, type TriggerInput } from "./trigger.js";

// Feature: collector, Property 9: Trigger precedence is total and deterministic
// **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.6**

function expected(i: TriggerInput) {
  if (!i.podExists) return "pod_deleted";
  if (i.hasImagePullWaiting) return "image_pull_failure";
  if (i.hasLastStateTerminated) return "container_terminated";
  if (i.podPhaseFailed) return "pod_failed";
  return null;
}

const inputArb = fc.record({
  podExists: fc.boolean(),
  hasImagePullWaiting: fc.boolean(),
  hasLastStateTerminated: fc.boolean(),
  podPhaseFailed: fc.boolean(),
});

describe("Property 9: Trigger precedence is total and deterministic", () => {
  it("matches the fixed precedence for every generated flag combination", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        expect(selectTrigger(input)).toBe(expected(input));
        expect(selectTrigger({ ...input })).toBe(selectTrigger(input));
      }),
      { numRuns: 100 },
    );
  });

  it("matches the precedence across all 16 combinations", () => {
    for (let bits = 0; bits < 16; bits++) {
      const input: TriggerInput = {
        podExists: (bits & 1) !== 0,
        hasImagePullWaiting: (bits & 2) !== 0,
        hasLastStateTerminated: (bits & 4) !== 0,
        podPhaseFailed: (bits & 8) !== 0,
      };
      expect(selectTrigger(input)).toBe(expected(input));
    }
  });

  it("returns null only when the pod exists and no other flag is set", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const noFailure =
          input.podExists &&
          !input.hasImagePullWaiting &&
          !input.hasLastStateTerminated &&
          !input.podPhaseFailed;
        expect(selectTrigger(input) === null).toBe(noFailure);
      }),
      { numRuns: 100 },
    );
  });
});
