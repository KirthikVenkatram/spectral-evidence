import fc from "fast-check";
import { validateCitations, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { classify } from "./classify.js";
import { Findings } from "./findings.js";
import {
  assertSomeNonEmptyClaims,
  classifierBundleArb,
  newClaimsTracker,
  rolloutScenarioBundleArb,
  trackClaims,
  type ClaimsTracker,
} from "./test-arbitraries.js";

/** Shared run count for every property in this file. */
const RUNS = 100;

describe("classify properties", () => {
  // Feature: classifier, Property 1: Classify never throws
  // **Validates: Requirements 13.1, 13.9, 17.5**
  describe("Property 1: Classify never throws and never skips a Rule", () => {
    const SKIPPED = /could not be evaluated/;
    const check = (bundle: EvidenceBundle, tracker: ClaimsTracker): void => {
      const findings = classify(bundle);
      trackClaims(tracker, findings);
      Findings.parse(findings);
      expect(findings.cannotEstablish.filter((c) => SKIPPED.test(c))).toEqual([]);
    };

    it("returns parsing Findings with no skipped Rule, for classifierBundleArb bundles", () => {
      const tracker = newClaimsTracker();
      fc.assert(
        fc.property(classifierBundleArb(), (bundle) => check(bundle, tracker)),
        { numRuns: RUNS },
      );
      assertSomeNonEmptyClaims(tracker);
    });

    it("returns parsing Findings with no skipped Rule, for rolloutScenarioBundleArb bundles", () => {
      const tracker = newClaimsTracker();
      fc.assert(
        fc.property(rolloutScenarioBundleArb(), ({ bundle }) => check(bundle, tracker)),
        { numRuns: RUNS },
      );
      assertSomeNonEmptyClaims(tracker);
    });

    it("handles bundles whose evidence content is replaced with malformed text", () => {
      const tracker = newClaimsTracker();
      const garbageArb = fc.oneof(
        fc.string({ maxLength: 60 }),
        fc.constantFrom("{", "[", "null", "123", '"x"', "{}", "[]", '{"status":', '{"a":{"b":[}'),
        fc.json(),
      );
      const malformedArb = fc.oneof(classifierBundleArb(), rolloutScenarioBundleArb().map((r) => r.bundle)).chain((bundle) =>
        fc
          .array(fc.tuple(fc.nat(Math.max(0, bundle.evidence.length - 1)), garbageArb), {
            minLength: 1,
            maxLength: 4,
          })
          .map((edits): EvidenceBundle => {
            const evidence = bundle.evidence.map((e) => ({ ...e }));
            for (const [i, content] of edits) {
              if (evidence[i]) evidence[i] = { ...evidence[i], content };
            }
            return { ...bundle, evidence };
          }),
      );
      fc.assert(
        fc.property(malformedArb, (bundle) => check(bundle, tracker)),
        { numRuns: RUNS },
      );
      expect(tracker.cases).toBeGreaterThanOrEqual(RUNS);
    });
  });

  // Feature: classifier, Property 2: Findings claims always validate against the Citation_Validator
  // **Validates: Requirements 4.5, 17.2**
  describe("Property 2: Findings claims always validate against the Citation_Validator", () => {
    it("validateCitations returns { ok: true } for classify claims", () => {
      const tracker = newClaimsTracker();
      fc.assert(
        fc.property(classifierBundleArb(), (bundle) => {
          const findings = classify(bundle);
          trackClaims(tracker, findings);
          expect(validateCitations(bundle, findings.claims)).toEqual({ ok: true });
        }),
        { numRuns: RUNS },
      );
      assertSomeNonEmptyClaims(tracker);
    });
  });

  // Feature: classifier, Property 3: Determinism
  // **Validates: Requirements 14.1**
  describe("Property 3: Determinism", () => {
    it("returns structurally equal Findings for structurally equal bundle copies", () => {
      const tracker = newClaimsTracker();
      fc.assert(
        fc.property(classifierBundleArb(), (bundle) => {
          const copy = structuredClone(bundle);
          const first = classify(bundle);
          const second = classify(copy);
          trackClaims(tracker, first);
          expect(second).toEqual(first);
        }),
        { numRuns: RUNS },
      );
      assertSomeNonEmptyClaims(tracker);
    });
  });
});

describe("classify noise-line invariance", () => {
  // Feature: classifier, Property 5: Noise-line invariance
  // **Validates: Requirements 14.4**
  describe("Property 5: Noise-line invariance", () => {
    it("appending a line without kube-probe to a log item does not change the verdict", () => {
      const tracker = newClaimsTracker();
      let withLogItem = 0;
      const noiseLineArb = fc
        .string({ minLength: 0, maxLength: 80 })
        .filter((s) => !s.includes("kube-probe") && !/[\r\n]/.test(s));
      fc.assert(
        fc.property(
          classifierBundleArb().chain((bundle) => {
            const logIdx = bundle.evidence
              .map((e, i) => (e.kind === "current_logs" || e.kind === "previous_logs" ? i : -1))
              .filter((i) => i >= 0);
            return fc.record({
              bundle: fc.constant(bundle),
              pick: logIdx.length > 0 ? fc.constantFrom(...logIdx) : fc.constant(-1),
              noise: fc.array(noiseLineArb, { minLength: 1, maxLength: 3 }),
            });
          }),
          ({ bundle, pick, noise }) => {
            const baseline = classify(bundle);
            trackClaims(tracker, baseline);
            if (pick < 0) return;
            withLogItem++;
            const evidence = bundle.evidence.map((e, i) =>
              i === pick ? { ...e, content: `${e.content}\n${noise.join("\n")}` } : e,
            );
            expect(classify({ ...bundle, evidence }).verdict).toBe(baseline.verdict);
          },
        ),
        { numRuns: RUNS },
      );
      assertSomeNonEmptyClaims(tracker);
      expect(withLogItem).toBeGreaterThan(0);
    });
  });
});

describe("classify order independence", () => {
  // Feature: classifier, Property 4: Evidence-order independence
  // **Validates: Requirements 14.2, 14.3**
  describe("Property 4: Evidence-order independence", () => {
    it("reordering evidence and missingEvidence does not change Findings", () => {
      const tracker = newClaimsTracker();
      fc.assert(
        fc.property(
          classifierBundleArb().chain((bundle) =>
            fc.record({
              bundle: fc.constant(bundle),
              evidence: fc.shuffledSubarray(bundle.evidence, {
                minLength: bundle.evidence.length,
                maxLength: bundle.evidence.length,
              }),
              missing: fc.shuffledSubarray(bundle.missingEvidence, {
                minLength: bundle.missingEvidence.length,
                maxLength: bundle.missingEvidence.length,
              }),
            }),
          ),
          ({ bundle, evidence, missing }) => {
            const baseline = classify(bundle);
            trackClaims(tracker, baseline);
            expect(classify({ ...bundle, evidence })).toEqual(baseline);
            expect(classify({ ...bundle, missingEvidence: missing })).toEqual(baseline);
            expect(classify({ ...bundle, evidence, missingEvidence: missing })).toEqual(baseline);
          },
        ),
        { numRuns: RUNS },
      );
      assertSomeNonEmptyClaims(tracker);
    });
  });
});
