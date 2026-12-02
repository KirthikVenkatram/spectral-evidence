// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { classify } from "@spectral/classifier";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import { burn, initChallenge } from "./challenge";

const dir = fileURLToPath(new URL("../../../../fixtures/captured/", import.meta.url));

const bundles: EvidenceBundle[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => {
    const parsed = parseBundle(JSON.parse(readFileSync(`${dir}${f}`, "utf8")));
    if (!parsed.success) throw new Error(`${f} failed parseBundle`);
    return parsed.data;
  });

// Order: confirmed < probable < hypothesis (lower rank = closer to confirmed).
const RANK = { confirmed: 0, probable: 1, hypothesis: 2 } as const;

describe("Evidence Challenge: burning", () => {
  it("has fixtures to test", () => {
    expect(bundles.length).toBeGreaterThan(0);
  });

  // Feature: morgue-ui, Property 1: Burning never raises a claim's level
  // **Validates: Requirements 9.18, 12.12**
  it("never raises the level of a claim present before and after any burn sequence", () => {
    const scenario = fc
      .integer({ min: 0, max: bundles.length - 1 })
      .chain((index) => {
        const ids = bundles[index]!.evidence.map((e) => e.id);
        return fc.record({
          index: fc.constant(index),
          // Repeats and already-burned IDs are allowed; burn() must handle them.
          burns: fc.array(fc.constantFrom(...ids), { maxLength: 12 }),
        });
      });

    fc.assert(
      fc.property(scenario, ({ index, burns }) => {
        const original = bundles[index]!;
        const before = new Map(classify(original).claims.map((c) => [c.id, c.level] as const));

        let state = initChallenge(original);
        for (const id of burns) state = burn(state, id);

        const after = classify(state.workingBundle).claims;
        for (const claim of after) {
          const prior = before.get(claim.id);
          if (prior === undefined) continue;
          expect(
            RANK[claim.level],
            `claim ${claim.id}: ${prior} -> ${claim.level} after burning [${state.burnedIds.join(", ")}] from ${original.pod.name}`,
          ).toBeGreaterThanOrEqual(RANK[prior]);
        }
      }),
      { numRuns: 200 },
    );
  });
});
