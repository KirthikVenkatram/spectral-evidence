import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { bundleArb, modelOutputForBundleArb } from "./testing/arbitraries.js";
import { createMockProvider, okStep, type MockStep } from "./testing/mockProvider.js";

const RUNS = 100;

// Config comes from injected env and a stub env-file reader, so no real .env is read.
function baseOptions(fetchImpl: typeof fetch): InvestigateOptions {
  return {
    fetch: fetchImpl,
    clock: () => new Date("2026-01-01T00:00:00.000Z"),
    sleep: async () => {},
    env: { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "test-model" },
    readEnvFile: () => undefined,
  };
}

// Whitespace as `String.prototype.trim` understands it.
const WS = [" ", "\t", "\n", "\r", "\v", "\f", "\u00a0", "\u2003", "\u2028", "\u2029", "\ufeff"];
const blankArb = fc.array(fc.constantFrom(...WS), { maxLength: 30 }).map((a) => a.join(""));

describe("investigate input properties", () => {
  // Feature: investigator, Property 1: Blank questions are always rejected before any request
  // **Validates: Requirements 1.6**
  it("Property 1: blank questions are always rejected before any request", async () => {
    await fc.assert(
      fc.asyncProperty(bundleArb(), blankArb, async (bundle, question) => {
        const mock = createMockProvider([okStep("{}")]);
        await expect(investigate(bundle, question, baseOptions(mock.fetch))).rejects.toThrow(/question/i);
        expect(mock.requests).toHaveLength(0);
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: investigator, Property 2: investigate never mutates its input bundle
  // **Validates: Requirements 1.7**
  it("Property 2: investigate never mutates its input bundle (resolve or reject)", async () => {
    const questionArb = fc.string({ unit: "grapheme", minLength: 1, maxLength: 40 }).filter((q) => q.trim() !== "");
    const failureArb = fc.constantFrom<MockStep>(
      { status: 500, body: "boom" },
      { status: 401, body: { error: { message: "unauthorized" } } },
      { throws: new Error("network down") },
    );
    await fc.assert(
      fc.asyncProperty(
        bundleArb(),
        questionArb,
        fc.boolean(),
        fc.nat(),
        fc.nat(),
        failureArb,
        async (bundle, question, provokeFailure, seedA, seedB, failure) => {
          const before = structuredClone(bundle);
          // Replies come from generated Model_Output (valid, fenced, malformed, schema-violating),
          // so runs cover success, retry-then-success and silence. Failure steps cover rejection.
          const [a, b] = fc.sample(modelOutputForBundleArb(bundle), { numRuns: 2, seed: seedA + seedB });
          const steps: MockStep[] = provokeFailure ? [failure] : [okStep(a!.text), okStep(b!.text)];
          const mock = createMockProvider(steps);
          try {
            await investigate(bundle, question, baseOptions(mock.fetch));
          } catch {
            // A rejection is allowed; the bundle must still be unchanged.
          }
          expect(bundle).toEqual(before);
        },
      ),
      { numRuns: RUNS },
    );
  });
});
