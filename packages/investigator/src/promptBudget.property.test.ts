import { readFileSync } from "node:fs";
import type { Findings } from "@spectral/classifier";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildPrompt } from "./prompt.js";
import { estimateTokens, fitPromptToBudget } from "./promptBudget.js";

// Feature: investigator, Property 13: The trimmed prompt keeps cited content and every ID

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
const base: EvidenceBundle = (() => {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  return parsed.data;
})();

const LOG_KINDS = new Set(["previous_logs", "current_logs"]);
const ids = base.evidence.map((e) => e.id);

/** Distinct, marker-free content so substring checks cannot match by accident. */
const contentArb = fc
  .tuple(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 1, max: 30 }))
  .map(([lineCount, width]) =>
    Array.from({ length: lineCount + 1 }, (_, i) => `row${i} ${"x".repeat(width)}`).join("\n"),
  );

const scenarioArb = fc.record({
  contents: fc.array(contentArb, { minLength: ids.length, maxLength: ids.length }),
  cited: fc.subarray(ids),
  budget: fc.integer({ min: 1, max: 9000 }),
  reserved: fc.integer({ min: 0, max: 3000 }),
});

describe("Property 13: fitPromptToBudget", () => {
  it("keeps every ID and all cited non-log content, and never lists a cited non-log item", () => {
    fc.assert(
      fc.property(scenarioArb, ({ contents, cited, budget, reserved }) => {
        const bundle: EvidenceBundle = {
          ...base,
          evidence: base.evidence.map((e, i) => ({ ...e, content: contents[i]! })),
        };
        const findings: Findings = {
          verdict: "OOM",
          claims: cited.length === 0
            ? []
            : [
                {
                  id: "c1",
                  level: "confirmed",
                  text: "classifier claim",
                  citations: cited.map((evidenceId) => ({ evidenceId, quote: "q" })),
                },
              ],
          cannotEstablish: [],
        };
        const input = { bundle, findings, question: "Why?" };
        const fitted = fitPromptToBudget(input, budget, reserved);
        const user = fitted.messages[1]!.content;

        for (const e of bundle.evidence) expect(user).toContain(`[evidence id=${e.id} kind=${e.kind}]`);
        for (const e of bundle.evidence) {
          if (cited.includes(e.id) && !LOG_KINDS.has(e.kind)) {
            expect(user).toContain(e.content);
            expect(fitted.trimmedEvidenceIds).not.toContain(e.id);
          }
        }
        expect(fitted.trimmedEvidenceIds).toEqual([...fitted.trimmedEvidenceIds].sort());
        expect(fitted.estimatedTokens).toBe(estimateTokens(fitted.messages));
        if (!fitted.overBudget) expect(fitted.estimatedTokens + reserved).toBeLessThanOrEqual(budget);

        const baseline = buildPrompt(input);
        if (estimateTokens(baseline) + reserved <= budget) {
          expect(fitted.messages).toEqual(baseline);
          expect(fitted.trimmedEvidenceIds).toEqual([]);
        }
      }),
      { numRuns: 100 },
    );
  });
});
