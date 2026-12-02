import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Answer, Claim, ClaimLevel } from "@spectral/schema";
import { applyLevelCap, computeLevelCap } from "./levelCap.js";

const RANK: Record<ClaimLevel, number> = { hypothesis: 0, probable: 1, confirmed: 2 };

const levelArb = fc.constantFrom<ClaimLevel>("hypothesis", "probable", "confirmed");
// A small ID pool makes shared and unshared evidence both common.
const idArb = fc.constantFrom("ev-a", "ev-b", "ev-c", "ev-d", "ev-e");

const claimArb = (prefix: string): fc.Arbitrary<Claim> =>
  fc
    .record({
      n: fc.nat(1000),
      text: fc.string({ minLength: 1 }),
      level: levelArb,
      citations: fc.array(
        fc.record({ evidenceId: idArb, quote: fc.string({ minLength: 1 }) }),
        { minLength: 1, maxLength: 4 },
      ),
    })
    .map(({ n, text, level, citations }) => ({
      id: `${prefix}-${n}`,
      text,
      level,
      citations,
    }));

const answerArb: fc.Arbitrary<Answer> = fc
  .record({
    question: fc.string({ minLength: 1 }),
    verdict: fc.string({ minLength: 1, maxLength: 32 }),
    claims: fc.array(claimArb("m"), { maxLength: 6 }),
    cannotEstablish: fc.array(fc.string()),
  })
  .map((a) => ({ ...a, silent: false }));

const classifierArb = fc.array(claimArb("c"), { maxLength: 6 });

const claim = (id: string, level: ClaimLevel, ...evidenceIds: string[]): Claim => ({
  id,
  text: `text ${id}`,
  level,
  citations: evidenceIds.map((evidenceId) => ({ evidenceId, quote: `quote ${evidenceId}` })),
});

const answerOf = (claims: Claim[]): Answer => ({
  question: "Why did it die?",
  verdict: "OOMKILLED",
  claims,
  cannotEstablish: ["previous_logs"],
  silent: false,
});

describe("Feature: investigator, Property 11: No claim's level ever exceeds its Level_Cap", () => {
  it("holds for any answer and any Classifier_Claims, including empty ones", () => {
    fc.assert(
      fc.property(answerArb, classifierArb, (answer, classifier) => {
        const { answer: capped } = applyLevelCap(answer, classifier);
        expect(capped.claims).toHaveLength(answer.claims.length);
        for (const c of capped.claims) {
          expect(RANK[c.level]).toBeLessThanOrEqual(RANK[computeLevelCap(c, classifier)]);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("weakest link: the cap equals the lowest of the per-ID highest classifier levels", () => {
    fc.assert(
      fc.property(claimArb("m"), classifierArb, (modelClaim, classifier) => {
        const perId: number[] = [];
        for (const id of new Set(modelClaim.citations.map((c) => c.evidenceId))) {
          const citing = classifier.filter((cc) => cc.citations.some((c) => c.evidenceId === id));
          // Cited IDs that no classifier claim cites are ignored.
          if (citing.length > 0) perId.push(Math.max(...citing.map((cc) => RANK[cc.level])));
        }
        const expected = perId.length === 0 ? 0 : Math.min(...perId);
        expect(RANK[computeLevelCap(modelClaim, classifier)]).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  it("caps every claim at hypothesis when there are no Classifier_Claims", () => {
    fc.assert(
      fc.property(answerArb, (answer) => {
        const { answer: capped } = applyLevelCap(answer, []);
        for (const c of capped.claims) expect(c.level).toBe("hypothesis");
      }),
      { numRuns: 100 },
    );
  });

  it("caps claims at hypothesis when they share no evidence with any Classifier_Claim", () => {
    fc.assert(
      fc.property(
        fc.array(claimArb("m"), { maxLength: 6 }),
        fc.array(claimArb("c"), { maxLength: 6 }),
        (modelClaims, classifier) => {
          // Re-point classifier citations to IDs outside the model's pool.
          const disjoint = classifier.map((c) => ({
            ...c,
            citations: c.citations.map((ct) => ({ ...ct, evidenceId: "ev-other" })),
          }));
          const { answer: capped } = applyLevelCap(answerOf(modelClaims), disjoint);
          for (const c of capped.claims) expect(c.level).toBe("hypothesis");
        },
      ),
      { numRuns: 100 },
    );
  });

  it("is idempotent and never raises a level", () => {
    fc.assert(
      fc.property(answerArb, classifierArb, (answer, classifier) => {
        const once = applyLevelCap(answer, classifier);
        const twice = applyLevelCap(once.answer, classifier);
        expect(twice.answer).toEqual(once.answer);
        expect(twice.changed).toBe(false);
        once.answer.claims.forEach((c, i) => {
          expect(RANK[c.level]).toBeLessThanOrEqual(RANK[answer.claims[i]!.level]);
        });
      }),
      { numRuns: 100 },
    );
  });
});

describe("computeLevelCap", () => {
  it("returns hypothesis with no Classifier_Claims", () => {
    expect(computeLevelCap(claim("m1", "confirmed", "ev-a"), [])).toBe("hypothesis");
  });

  it("returns hypothesis when no evidence ID is shared", () => {
    expect(computeLevelCap(claim("m1", "confirmed", "ev-a"), [claim("c1", "confirmed", "ev-b")])).toBe(
      "hypothesis",
    );
  });

  it("takes the highest classifier level per evidence ID, then the lowest across IDs", () => {
    const classifier = [
      claim("c1", "probable", "ev-a"),
      claim("c2", "confirmed", "ev-a"),
      claim("c3", "confirmed", "ev-b"),
      claim("c4", "probable", "ev-c"),
    ];
    expect(computeLevelCap(claim("m1", "confirmed", "ev-a", "ev-b"), classifier)).toBe("confirmed");
    expect(computeLevelCap(claim("m1", "confirmed", "ev-a", "ev-c"), classifier)).toBe("probable");
    // Unknown IDs are supporting evidence and do not lower the cap.
    expect(computeLevelCap(claim("m1", "confirmed", "ev-b", "ev-unknown"), classifier)).toBe("confirmed");
  });

  it("keeps a claim citing E001 (image, confirmed) plus uncited events at confirmed", () => {
    const classifier = [claim("image", "confirmed", "E001")];
    const answer = answerOf([claim("a1", "confirmed", "E001", "E004", "E005")]);
    expect(computeLevelCap(answer.claims[0]!, classifier)).toBe("confirmed");
    const { answer: capped, changed } = applyLevelCap(answer, classifier);
    expect(capped.claims[0]!.level).toBe("confirmed");
    expect(changed).toBe(false);
  });

  it("caps at hypothesis when the claim cites only IDs that no classifier claim cites", () => {
    const classifier = [claim("image", "confirmed", "E001")];
    expect(computeLevelCap(claim("m1", "confirmed", "E004", "E005"), classifier)).toBe("hypothesis");
  });

  it("counts an ID cited only by a hypothesis classifier claim as a hypothesis link", () => {
    const classifier = [claim("c1", "confirmed", "E001"), claim("c2", "hypothesis", "E002")];
    expect(computeLevelCap(claim("m1", "confirmed", "E001", "E002"), classifier)).toBe("hypothesis");
  });

  it("caps a claim citing E001 (oom, confirmed) and E009 (rollout, probable) at probable", () => {
    const classifier = [claim("oom", "confirmed", "E001"), claim("rollout", "probable", "E009")];
    const answer = answerOf([claim("a1", "confirmed", "E001", "E009")]);
    expect(computeLevelCap(answer.claims[0]!, classifier)).toBe("probable");
    const { answer: capped, changed } = applyLevelCap(answer, classifier);
    expect(capped.claims[0]!.level).toBe("probable");
    expect(changed).toBe(true);
  });
});

describe("applyLevelCap", () => {
  it("lowers a claim above its cap and sets changed", () => {
    const answer = answerOf([claim("m1", "confirmed", "ev-a")]);
    const { answer: capped, changed } = applyLevelCap(answer, [claim("c1", "probable", "ev-a")]);
    expect(capped.claims[0]!.level).toBe("probable");
    expect(changed).toBe(true);
  });

  it("lowers to hypothesis when nothing supports the claim", () => {
    const { answer: capped, changed } = applyLevelCap(answerOf([claim("m1", "probable", "ev-a")]), []);
    expect(capped.claims[0]!.level).toBe("hypothesis");
    expect(changed).toBe(true);
  });

  it("leaves claims at or below their cap unchanged and reports changed false", () => {
    const answer = answerOf([claim("m1", "probable", "ev-a"), claim("m2", "hypothesis", "ev-b")]);
    const classifier = [claim("c1", "confirmed", "ev-a"), claim("c2", "probable", "ev-b")];
    const { answer: capped, changed } = applyLevelCap(answer, classifier);
    expect(capped).toEqual(answer);
    expect(changed).toBe(false);
  });

  it("reports changed true when only some claims are lowered", () => {
    const answer = answerOf([claim("m1", "probable", "ev-a"), claim("m2", "confirmed", "ev-b")]);
    const classifier = [claim("c1", "confirmed", "ev-a"), claim("c2", "hypothesis", "ev-b")];
    const { answer: capped, changed } = applyLevelCap(answer, classifier);
    expect(capped.claims.map((c) => c.level)).toEqual(["probable", "hypothesis"]);
    expect(changed).toBe(true);
  });

  it("handles an answer with no claims", () => {
    const answer = answerOf([]);
    const { answer: capped, changed } = applyLevelCap(answer, [claim("c1", "confirmed", "ev-a")]);
    expect(capped).toEqual(answer);
    expect(changed).toBe(false);
  });

  it("changes no field other than level and does not mutate the input", () => {
    const answer = answerOf([claim("m1", "confirmed", "ev-a", "ev-b"), claim("m2", "confirmed", "ev-c")]);
    const snapshot = structuredClone(answer);
    const { answer: capped } = applyLevelCap(answer, [claim("c1", "probable", "ev-a"), claim("c2", "probable", "ev-b")]);

    expect(answer).toEqual(snapshot);
    const { claims: cappedClaims, ...cappedRest } = capped;
    const { claims: origClaims, ...origRest } = snapshot;
    expect(cappedRest).toEqual(origRest);
    cappedClaims.forEach((c, i) => {
      const { level: _l1, ...rest } = c;
      const { level: _l2, ...origClaimRest } = origClaims[i]!;
      expect(rest).toEqual(origClaimRest);
    });
    expect(capped.claims[0]!.level).toBe("probable");
    expect(capped.claims[1]!.level).toBe("hypothesis");
  });
});
