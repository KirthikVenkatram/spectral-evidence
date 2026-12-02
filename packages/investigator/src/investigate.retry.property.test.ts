import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classify } from "@spectral/classifier";
import { parseBundle, type Answer, type EvidenceBundle } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { parseModelOutput } from "./parser.js";
import { ProviderError } from "./providerClient.js";
import { redactEvidence } from "./redact.js";
import { createMockProvider, okStep, type MockStep } from "./testing/mockProvider.js";
import { validateAttempt } from "./validate.js";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const parsedBundle = parseBundle(JSON.parse(readFileSync(resolve(repoRoot, "fixtures/captured/oom-ghost.json"), "utf8")));
if (!parsedBundle.success) throw new Error("fixtures/captured/oom-ghost.json failed parseBundle");
const bundle: EvidenceBundle = parsedBundle.data;

const QUESTION = "Why did the pod die?";
const FIXED_NOW = new Date("2026-01-02T03:04:05.000Z");
const redacted = redactEvidence(bundle).bundle;
const findings = classify(redacted);

const validAnswer: Answer = {
  question: QUESTION,
  verdict: findings.verdict,
  silent: false,
  claims: findings.claims.map((c, i) => ({ ...c, id: `a${i + 1}`, text: `Model view: ${c.text}` })),
  cannotEstablish: [],
};

type InvalidKind = "notJson" | "schemaViolating" | "unknownEvidence" | "badVerdict";

const VALID_TEXT = JSON.stringify(validAnswer);

function invalidText(kind: InvalidKind): string {
  switch (kind) {
    case "notJson":
      return "this is not json {";
    case "schemaViolating":
      return JSON.stringify({ question: 42 });
    case "unknownEvidence":
      return JSON.stringify({
        ...validAnswer,
        claims: validAnswer.claims.map((c) => ({
          ...c,
          citations: c.citations.map((ci) => ({ ...ci, evidenceId: "no-such-evidence-id" })),
        })),
      });
    case "badVerdict":
      return JSON.stringify({ ...validAnswer, verdict: "NOT-THE-VERDICT" });
  }
}

/** Failure messages the investigator itself produces for an invalid output, computed with the real parser and validator. */
function expectedMessages(text: string): string[] {
  const parsed = parseModelOutput(text);
  if (!parsed.ok) return parsed.messages;
  const outcome = validateAttempt({ parsed: parsed.answer, bundle: redacted, findings, question: QUESTION });
  if (outcome.ok) throw new Error("expected an invalid output");
  return outcome.messages;
}

function options(fetchImpl: typeof fetch): InvestigateOptions {
  return {
    fetch: fetchImpl,
    clock: () => FIXED_NOW,
    sleep: async () => {},
    env: { LLM_BASE_URL: "https://llm.example.test/v1", LLM_MODEL: "test-model", LLM_API_KEY: "test-key" },
    readEnvFile: () => undefined,
  };
}

function promptText(request: { json: unknown }): string {
  const body = request.json as { messages: { content: string }[] };
  return body.messages.map((m) => m.content).join("\n");
}

describe("investigate retry/silence scenarios", () => {
  it("fixture yields classifier claims to build a valid answer from", () => {
    expect(validAnswer.claims.length).toBeGreaterThan(0);
  });

  it("passes on Attempt 1 with exactly one request (11.2)", async () => {
    const mock = createMockProvider([okStep(VALID_TEXT)]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(mock.requests).toHaveLength(1);
    expect(result.provenance.attempts).toBe(1);
    expect(result.answer.silent).toBe(false);
  });

  it("passes on Attempt 2 with the Attempt 1 failure messages in the second prompt (11.3, 11.4)", async () => {
    const bad = invalidText("unknownEvidence");
    const mock = createMockProvider([okStep(bad), okStep(VALID_TEXT)]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(mock.requests).toHaveLength(2);
    expect(result.provenance.attempts).toBe(2);
    expect(result.answer.silent).toBe(false);
    const messages = expectedMessages(bad);
    expect(messages.length).toBeGreaterThan(0);
    const second = promptText(mock.requests[1]!);
    for (const m of messages) expect(second).toContain(m);
  });

  it("returns a Silent_Answer after two failures with attempts 2 and no third request (11.5, 11.6, 11.7)", async () => {
    const mock = createMockProvider([okStep(invalidText("notJson")), okStep(invalidText("schemaViolating")), okStep(VALID_TEXT)]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(mock.requests).toHaveLength(2);
    expect(result.answer.silent).toBe(true);
    expect(result.answer.verdict).toBe("SILENT");
    expect(result.answer.claims).toEqual([]);
    expect(result.provenance.attempts).toBe(2);
    expect(result.provenance.levelCapChanged).toBe(false);
  });

  it("rejects with ProviderError on Attempt 1 and never yields a Silent_Answer (12.6)", async () => {
    const mock = createMockProvider([{ status: 500, body: "boom" }]);
    await expect(investigate(bundle, QUESTION, options(mock.fetch))).rejects.toBeInstanceOf(ProviderError);
    expect(mock.requests).toHaveLength(1);
  });

  const jsonValidateFailed = {
    status: 400,
    body: JSON.stringify({ error: { code: "json_validate_failed", message: "Failed to generate JSON.", failed_generation: "{" } }),
  };

  it("retries once after json_validate_failed and then accepts a valid answer", async () => {
    const mock = createMockProvider([jsonValidateFailed, okStep(VALID_TEXT)]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(mock.requests).toHaveLength(2);
    expect(result.provenance.attempts).toBe(2);
    expect(result.answer.silent).toBe(false);
    expect(promptText(mock.requests[1]!)).toContain("json_validate_failed");
  });

  it("goes silent after two json_validate_failed responses, with reasons and no third request", async () => {
    const mock = createMockProvider([jsonValidateFailed, jsonValidateFailed, okStep(VALID_TEXT)]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(mock.requests).toHaveLength(2);
    expect(result.answer.silent).toBe(true);
    expect(result.provenance.attempts).toBe(2);
    expect(result.provenance.failureReasons).toHaveLength(2);
    expect(result.provenance.failureReasons[0]).toContain("attempt 1");
  });

  it("rejects with ProviderError on Attempt 2 and never yields a Silent_Answer (12.6)", async () => {
    const mock = createMockProvider([okStep(invalidText("notJson")), { status: 500, body: "boom" }]);
    await expect(investigate(bundle, QUESTION, options(mock.fetch))).rejects.toBeInstanceOf(ProviderError);
    expect(mock.requests).toHaveLength(2);
  });
});

// Feature: investigator, Property 12: The retry/silence state machine is exact
describe("Feature: investigator, Property 12: The retry/silence state machine is exact", () => {
  const kindArb = fc.constantFrom<InvalidKind>("notJson", "schemaViolating", "unknownEvidence", "badVerdict");
  const outcomeArb = fc.oneof(
    fc.constant<{ valid: true }>({ valid: true }),
    kindArb.map((kind) => ({ valid: false as const, kind })),
  );

  /**
   * **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 17.8**
   */
  it("sends one request when Attempt 1 is valid, else exactly one more, and never a third", async () => {
    await fc.assert(
      fc.asyncProperty(outcomeArb, outcomeArb, async (o1, o2) => {
        const text = (o: typeof o1): string => (o.valid ? VALID_TEXT : invalidText(o.kind));
        const text1 = text(o1);
        const steps: MockStep[] = [okStep(text1), okStep(text(o2)), okStep(VALID_TEXT)];
        const mock = createMockProvider(steps);

        const result = await investigate(bundle, QUESTION, options(mock.fetch));

        if (o1.valid) {
          expect(mock.requests).toHaveLength(1);
          expect(result.provenance.attempts).toBe(1);
          expect(result.answer.silent).toBe(false);
          return;
        }

        expect(mock.requests).toHaveLength(2);
        const second = promptText(mock.requests[1]!);
        for (const m of expectedMessages(text1)) expect(second).toContain(m);

        expect(result.provenance.attempts).toBe(2);
        if (o2.valid) {
          expect(result.answer.silent).toBe(false);
        } else {
          expect(result.answer.silent).toBe(true);
          expect(result.answer.verdict).toBe("SILENT");
          expect(result.answer.claims).toEqual([]);
          expect(result.provenance.levelCapChanged).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });
});
