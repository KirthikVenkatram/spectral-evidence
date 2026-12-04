// @vitest-environment node
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Claim, ClaimLevel } from "@spectral/schema";
import { verdictLabel } from "./verdictLabel";

const RUNS = { numRuns: 100 };
const VERDICT_RULE: Record<string, string> = {
  OOM: "oom",
  PROBE: "probe",
  IMAGE: "image",
  ROLLOUT: "rollout",
  DELETED: "deleted",
};
const VERDICTS = Object.keys(VERDICT_RULE);
const LEVELS: ClaimLevel[] = ["confirmed", "probable", "hypothesis"];

const idArb = fc.integer({ min: 1, max: 99 }).map((n) => `E${String(n).padStart(3, "0")}`);
const levelArb = fc.constantFrom(...LEVELS);
const verdictArb = fc.constantFrom(...VERDICTS);
const triggerArb = fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim().length > 0);

function makeClaim(rule: string, level: ClaimLevel, ids: string[]): Claim {
  return {
    id: rule,
    statement: "synthetic statement",
    level,
    citations: ids.map((evidenceId) => ({ evidenceId, quote: "synthetic quote" })),
  } as unknown as Claim;
}

const decoyArb = fc.array(
  fc.record({ rule: fc.constantFrom("other-a", "other-b"), level: levelArb, ids: fc.array(idArb, { maxLength: 2 }) }),
  { maxLength: 3 },
);

describe("verdictLabel properties", () => {
  // Feature: morgue-ui-seance-restyle, Property 3: A citing claim's verdict line always reports that claim's level and first citation
  // **Validates: Requirements 6.7, 18.11**
  it("returns '<level> · <first citation id>' regardless of trigger", () => {
    fc.assert(
      fc.property(
        verdictArb,
        levelArb,
        fc.array(idArb, { minLength: 1, maxLength: 4 }),
        triggerArb,
        decoyArb,
        (verdict, level, ids, trigger, decoys) => {
          const claim = makeClaim(VERDICT_RULE[verdict]!, level, ids);
          const others = decoys.map((d) => makeClaim(d.rule, d.level, d.ids));
          expect(verdictLabel(verdict, [...others, claim], trigger)).toBe(`${level} · ${ids[0]}`);
        },
      ),
      RUNS,
    );
  });

  // Feature: morgue-ui-seance-restyle, Property 4: A trigger-only verdict never reads "no claim supported" and always names its trigger
  // **Validates: Requirements 6.9, 6.10, 18.11**
  it("names the verdict and trigger and never says 'no claim supported'", () => {
    fc.assert(
      fc.property(verdictArb, levelArb, triggerArb, decoyArb, (verdict, level, trigger, decoys) => {
        const claim = makeClaim(VERDICT_RULE[verdict]!, level, []);
        const others = decoys.map((d) => makeClaim(d.rule, d.level, d.ids));
        const label = verdictLabel(verdict, [...others, claim], trigger);
        expect(label).not.toBe("no claim supported");
        expect(label).toContain(verdict);
        expect(label).toContain(trigger);
      }),
      RUNS,
    );
  });
});
