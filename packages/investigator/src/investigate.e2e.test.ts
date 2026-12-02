import { readFileSync } from "node:fs";
import { classify } from "@spectral/classifier";
import { parseBundle, validateCitations } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { QuestionsManifest } from "./cli/manifest.js";
import { investigate } from "./investigate.js";
import { computeLevelCap } from "./levelCap.js";
import { InvestigationResult } from "@spectral/schema";
import { redactEvidence } from "./redact.js";

// Live end-to-end test against the real provider from Llm_Config.
// Skipped unless SPECTRAL_LLM_E2E=1. Asserts structure only, never model wording.
// **Validates: Requirements 17.12, 17.13**

const repoRoot = new URL("../../../", import.meta.url);
const LEVEL_RANK = { hypothesis: 0, probable: 1, confirmed: 2 } as const;

describe.skipIf(process.env.SPECTRAL_LLM_E2E !== "1")("investigate (live provider E2E)", () => {
  it(
    "returns a schema-valid, citation-valid, level-capped result",
    async () => {
      const manifest = QuestionsManifest.parse(
        JSON.parse(readFileSync(new URL("demo/questions.json", repoRoot), "utf8")),
      );
      const entry = manifest.bundles.find((b) => b.bundle.endsWith("oom-ghost.json")) ?? manifest.bundles[0]!;
      const question = entry.questions[0]!;

      const parsed = parseBundle(JSON.parse(readFileSync(new URL(entry.bundle, repoRoot), "utf8")));
      if (!parsed.success) throw new Error("fixture bundle failed to parse");

      // Default options: config comes from loadLlmConfig via process.env / ./.env.
      const result = await investigate(parsed.data, question);

      expect(InvestigationResult.safeParse(result).success).toBe(true);

      // The investigator validates against the redacted bundle; do the same here.
      const { bundle: redacted } = redactEvidence(parsed.data);
      expect(validateCitations(redacted, result.answer.claims)).toEqual({ ok: true });

      const classifierClaims = classify(redacted).claims;
      for (const claim of result.answer.claims) {
        const cap = computeLevelCap(claim, classifierClaims);
        expect(LEVEL_RANK[claim.level]).toBeLessThanOrEqual(LEVEL_RANK[cap]);
      }
    },
    120_000,
  );
});
