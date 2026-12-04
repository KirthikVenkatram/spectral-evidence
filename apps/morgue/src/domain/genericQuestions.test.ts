import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { GENERIC_QUESTIONS, questionsWithFallback } from "./genericQuestions.js";
import { presetQuestions } from "./presetQuestions.js";
import { publicAnswerIndex } from "../testing/fixtures.js";

describe("generic questions", () => {
  it("are exactly the three agreed questions", () => {
    expect([...GENERIC_QUESTIONS]).toEqual(["Why did it die?", "Was it the rollout?", "Is the node healthy?"]);
  });

  it("are used when the bundle id has no preset questions", () => {
    fc.assert(
      fc.property(fc.uuid(), (id) => {
        const index = publicAnswerIndex();
        fc.pre(presetQuestions(index, id).length === 0);
        expect(questionsWithFallback(index, id)).toEqual([...GENERIC_QUESTIONS]);
      }),
      { numRuns: 100 },
    );
  });

  it("are not used when the bundle id has its own preset questions", () => {
    const index = publicAnswerIndex();
    const known = index[0]!.bundleId;
    expect(questionsWithFallback(index, known)).toEqual(presetQuestions(index, known));
    expect(questionsWithFallback(index, known)).not.toEqual([...GENERIC_QUESTIONS]);
  });

  it("use the generic list for an empty index", () => {
    expect(questionsWithFallback([], "any")).toEqual([...GENERIC_QUESTIONS]);
  });
});
