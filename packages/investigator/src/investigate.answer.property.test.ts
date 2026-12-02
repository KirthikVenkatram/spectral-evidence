import { classify } from "@spectral/classifier";
import {
  Answer,
  parseBundle,
  validateCitations,
  withoutEvidence,
  type Claim,
  type ClaimLevel,
  type EvidenceBundle,
} from "@spectral/schema";
import fc from "fast-check";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { computeLevelCap } from "./levelCap.js";
import { redactEvidence } from "./redact.js";
import { bundleArb, claimArb, modelOutputForBundleArb } from "./testing/arbitraries.js";
import { createMockProvider, okStep, type MockStep } from "./testing/mockProvider.js";

// Feature: investigator, Property 9: No claim without a fully valid citation survives into the returned Answer
// Feature: investigator, Property 10: Every returned Answer is well-formed and silence implies no claims
// Feature: investigator, Property 11: No claim's level ever exceeds its Level_Cap
// **Validates: Requirements 1.5, 9.2, 9.3, 9.4, 9.5, 9.9, 10.2, 10.8, 10.9, 11.8, 17.2, 17.3, 17.4**

const RUNS = { numRuns: 100 };
const RANK: Record<ClaimLevel, number> = { hypothesis: 0, probable: 1, confirmed: 2 };

const ENV = {
  LLM_BASE_URL: "https://llm.example.test/v1",
  LLM_MODEL: "test-model",
  LLM_API_KEY: "test-key-not-a-secret",
};

function optionsFor(steps: MockStep[] | ((i: number) => MockStep)) {
  const provider = createMockProvider(typeof steps === "function" ? (_r, i) => steps(i) : steps);
  const options: InvestigateOptions = {
    fetch: provider.fetch,
    clock: () => new Date("2024-01-01T00:00:00.000Z"),
    sleep: async () => {},
    env: ENV,
    readEnvFile: () => undefined,
  };
  return { provider, options };
}

beforeAll(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterAll(() => {
  vi.restoreAllMocks();
});

const QUESTION = "Why did it die?";

// An empty message.content is a ProviderError (Requirement 3.5), not a Model_Output, so it is excluded.
const nonEmptyOutputArb = (bundle: EvidenceBundle) => modelOutputForBundleArb(bundle).filter((o) => o.text.length > 0);

/** The evidence the validator sees: the bundle after redaction. */
const redactedOf = (bundle: EvidenceBundle): EvidenceBundle => redactEvidence(bundle).bundle;

const renumber = (claims: Claim[]): Claim[] => claims.map((c, i) => ({ ...c, id: `c${i + 1}` }));

function loadFixture(name: string): EvidenceBundle {
  const url = new URL(`../../../fixtures/captured/${name}.json`, import.meta.url);
  const parsed = parseBundle(JSON.parse(readFileSync(url, "utf8")));
  if (!parsed.success) throw new Error(`fixture ${name} does not parse`);
  return parsed.data;
}

/** Each captured fixture, plus every reduction obtained by removing one item with withoutEvidence. */
function fixtureAndReductions(): EvidenceBundle[] {
  const names = ["grimstone-payments-worker", "grimstone-deleted-pod", "probe-ghost", "image-ghost", "oom-ghost"];
  const out: EvidenceBundle[] = [];
  for (const name of names) {
    const bundle = loadFixture(name);
    out.push(bundle);
    for (const item of bundle.evidence) {
      const reduced = withoutEvidence(bundle, item.id);
      if (reduced.success) out.push(reduced.data);
    }
  }
  return out;
}

const bundleWithOptionalRemoval: fc.Arbitrary<EvidenceBundle> = bundleArb({ minEvidence: 1 }).chain((bundle) =>
  fc.option(fc.constantFrom(...bundle.evidence.map((e) => e.id)), { nil: undefined }).map((id) => {
    if (id === undefined) return bundle;
    const reduced = withoutEvidence(bundle, id);
    return reduced.success ? reduced.data : bundle;
  }),
);

describe("investigate answer properties", () => {
  it("Property 9: no claim lacking a fully valid citation survives the retry flow", async () => {
    await fc.assert(
      fc.asyncProperty(
        bundleWithOptionalRemoval.chain((bundle) =>
          fc.tuple(
            fc.constant(bundle),
            nonEmptyOutputArb(redactedOf(bundle)),
            nonEmptyOutputArb(redactedOf(bundle)),
          ),
        ),
        async ([bundle, out1, out2]) => {
          const { provider, options } = optionsFor([okStep(out1.text), okStep(out2.text)]);
          const result = await investigate(bundle, QUESTION, options);
          const evidence = redactedOf(bundle);

          // Never more than one retry.
          expect(provider.requests.length).toBeLessThanOrEqual(2);
          expect(result.provenance.attempts).toBe(provider.requests.length);

          // Every surviving claim has at least one citation and every citation validates.
          for (const claim of result.answer.claims) expect(claim.citations.length).toBeGreaterThan(0);
          expect(validateCitations(evidence, result.answer.claims).ok).toBe(true);

          if (result.answer.silent) {
            expect(result.answer.claims).toEqual([]);
            expect(result.provenance.attempts).toBe(2);
          }
        },
      ),
      RUNS,
    );
  });

  it("Property 9: an Attempt 1 with a bad citation never reaches the answer", async () => {
    await fc.assert(
      fc.asyncProperty(
        bundleArb({ minEvidence: 1, variant: "plain" }).chain((bundle) =>
          fc.tuple(
            fc.constant(bundle),
            claimArb(bundle, { kinds: ["unknownId", "nonSubstringQuote"] }),
          ),
        ),
        async ([bundle, bad]) => {
          const badAnswer = { question: QUESTION, verdict: "SILENT", claims: [bad.claim], cannotEstablish: [], silent: false };
          const { provider, options } = optionsFor(() => okStep(JSON.stringify(badAnswer)));
          const result = await investigate(bundle, QUESTION, options);
          expect(provider.requests.length).toBe(2);
          expect(result.answer.silent).toBe(true);
          expect(result.answer.claims).toEqual([]);
        },
      ),
      RUNS,
    );
  });

  it("Property 10: every returned Answer passes the Answer schema and silence implies no claims", async () => {
    await fc.assert(
      fc.asyncProperty(
        bundleWithOptionalRemoval.chain((bundle) =>
          fc.tuple(
            fc.constant(bundle),
            nonEmptyOutputArb(redactedOf(bundle)),
            nonEmptyOutputArb(redactedOf(bundle)),
          ),
        ),
        async ([bundle, out1, out2]) => {
          const { options } = optionsFor([okStep(out1.text), okStep(out2.text)]);
          const result = await investigate(bundle, QUESTION, options);
          expect(Answer.safeParse(result.answer).success).toBe(true);
          expect(result.answer.question).toBe(QUESTION);
          if (result.answer.silent) {
            expect(result.answer.claims).toHaveLength(0);
            expect(result.answer.verdict).toBe("SILENT");
          }
        },
      ),
      RUNS,
    );
  });

  it("Property 11: no claim level exceeds its Level_Cap on random bundles, with and without removal", async () => {
    await fc.assert(
      fc.asyncProperty(
        bundleWithOptionalRemoval.chain((bundle) => {
          const evidence = redactedOf(bundle);
          return fc.tuple(
            fc.constant(bundle),
            fc.array(
              claimArb(evidence, { kinds: ["valid"] }).chain((g) =>
                fc.constantFrom<ClaimLevel>("confirmed", "probable", "hypothesis").map((level) => ({ ...g.claim, level })),
              ),
              { minLength: 1, maxLength: 4 },
            ),
          );
        }),
        async ([bundle, claims]) => {
          const evidence = redactedOf(bundle);
          const findings = classify(evidence);
          const answer = {
            question: QUESTION,
            verdict: findings.verdict,
            claims: renumber(claims),
            cannotEstablish: [],
            silent: false,
          };
          const { options } = optionsFor(() => okStep(JSON.stringify(answer)));
          const result = await investigate(bundle, QUESTION, options);
          for (const claim of result.answer.claims) {
            expect(RANK[claim.level]).toBeLessThanOrEqual(RANK[computeLevelCap(claim, findings.claims)]);
          }
        },
      ),
      RUNS,
    );
  });

  it("Property 11: no claim level exceeds its Level_Cap on captured fixtures and their withoutEvidence reductions", async () => {
    const bundles = fixtureAndReductions();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...bundles).chain((bundle) => {
          const evidence = redactedOf(bundle);
          return fc.tuple(
            fc.constant(bundle),
            fc.array(
              claimArb(evidence, { kinds: ["valid"] }).map((g) => ({ ...g.claim, level: "confirmed" as const })),
              { minLength: 1, maxLength: 3 },
            ),
          );
        }),
        async ([bundle, claims]) => {
          const findings = classify(redactedOf(bundle));
          const answer = {
            question: QUESTION,
            verdict: findings.verdict,
            claims: renumber(claims),
            cannotEstablish: [],
            silent: false,
          };
          const { options } = optionsFor(() => okStep(JSON.stringify(answer)));
          const result = await investigate(bundle, QUESTION, options);
          for (const claim of result.answer.claims) {
            expect(RANK[claim.level]).toBeLessThanOrEqual(RANK[computeLevelCap(claim, findings.claims)]);
          }
          expect(validateCitations(redactedOf(bundle), result.answer.claims).ok).toBe(true);
        },
      ),
      RUNS,
    );
  });
});
