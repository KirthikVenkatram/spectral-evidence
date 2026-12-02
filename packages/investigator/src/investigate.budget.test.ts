import { readFileSync } from "node:fs";
import { classify } from "@spectral/classifier";
import { parseBundle, validateCitations, type Claim, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { ProviderError } from "./providerClient.js";
import { STUB_TEXT } from "./promptBudget.js";
import { createMockProvider, okStep } from "./testing/mockProvider.js";

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
const QUESTION = "What killed this pod?";
const MARKER = "UNCITED-QUOTE-LINE";

function loadBundle(): EvidenceBundle {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  return parsed.data;
}

/** oom-ghost with a large evidence item that no classifier claim cites. */
function oversizedBundle(): { bundle: EvidenceBundle; targetId: string } {
  const base = loadBundle();
  const cited = new Set(classify(base).claims.flatMap((c) => c.citations.map((x) => x.evidenceId)));
  const target = base.evidence.find((e) => e.kind === "neighbor_pod" && !cited.has(e.id));
  if (!target) throw new Error("fixture has no uncited neighbor_pod item");
  const content = `${MARKER}\n${"filler line that is not cited by anyone\n".repeat(700)}`;
  return {
    bundle: { ...base, evidence: base.evidence.map((e) => (e.id === target.id ? { ...e, content } : e)) },
    targetId: target.id,
  };
}

function options(fetch: typeof globalThis.fetch, extra: Partial<InvestigateOptions> = {}): InvestigateOptions {
  return {
    fetch,
    clock: () => new Date("2026-01-01T00:00:00Z"),
    sleep: async () => {},
    env: { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "mock-model" },
    readEnvFile: () => undefined,
    ...extra,
  };
}

function answerFor(bundle: EvidenceBundle, targetId: string): string {
  const findings = classify(bundle);
  const claim: Claim = {
    id: "a1",
    level: "hypothesis",
    text: "The oversized item was present.",
    citations: [{ evidenceId: targetId, quote: MARKER }],
  };
  return JSON.stringify({
    question: QUESTION,
    verdict: findings.verdict,
    claims: [claim],
    cannotEstablish: [],
    silent: false,
  });
}

function userContent(body: unknown): string {
  const messages = (body as { messages: Array<{ role: string; content: string }> }).messages;
  return messages.find((m) => m.role === "user")!.content;
}

describe("prompt token budget in investigate", () => {
  it("trims by default (budget 4500), records it in provenance, and validates quotes against the full bundle", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));

    const result = await investigate(bundle, QUESTION, options(mock.fetch));

    expect(mock.requests).toHaveLength(1);
    const user = userContent(mock.requests[0]!.json);
    expect(user).toContain(`[evidence id=${targetId} kind=neighbor_pod]\n${STUB_TEXT}`);
    expect(user).not.toContain(MARKER);

    // The model quoted text it never saw. It still validates, because validation uses the full bundle.
    expect(result.answer.silent).toBe(false);
    expect(validateCitations(bundle, result.answer.claims).ok).toBe(true);
    expect(result.provenance.promptTrimmed).toBe(true);
    expect(result.provenance.trimmedEvidenceIds).toContain(targetId);
    expect(result.provenance.trimmedEvidenceIds).toEqual([...result.provenance.trimmedEvidenceIds].sort());
  });

  it("reports promptTrimmed false and no IDs when the prompt fits", async () => {
    const bundle = loadBundle();
    const target = bundle.evidence[0]!;
    const findings = classify(bundle);
    const claim: Claim = {
      id: "a1",
      level: "hypothesis",
      text: "Something happened.",
      citations: [{ evidenceId: target.id, quote: target.content.slice(0, 10) }],
    };
    const mock = createMockProvider(() =>
      okStep(
        JSON.stringify({ question: QUESTION, verdict: findings.verdict, claims: [claim], cannotEstablish: [], silent: false }),
      ),
    );
    // The default prompt share is 2000 tokens (4500 - 2500), so use a roomy budget for "fits".
    const result = await investigate(bundle, QUESTION, options(mock.fetch, { maxPromptTokens: 100_000 }));
    expect(result.provenance.promptTrimmed).toBe(false);
    expect(result.provenance.trimmedEvidenceIds).toEqual([]);
    expect(userContent(mock.requests[0]!.json)).not.toContain(STUB_TEXT);
  });

  it("honours options.maxPromptTokens over LLM_MAX_PROMPT_TOKENS", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));
    const env = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m", LLM_MAX_PROMPT_TOKENS: "1000000" };

    const roomy = await investigate(bundle, QUESTION, options(mock.fetch, { env }));
    expect(roomy.provenance.promptTrimmed).toBe(false);

    const tight = await investigate(bundle, QUESTION, options(mock.fetch, { env, maxPromptTokens: 2500 }));
    expect(tight.provenance.promptTrimmed).toBe(true);
  });

  it("reads LLM_MAX_PROMPT_TOKENS from the environment", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));
    const env = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m", LLM_MAX_PROMPT_TOKENS: "2500" };
    const result = await investigate(bundle, QUESTION, options(mock.fetch, { env }));
    expect(result.provenance.promptTrimmed).toBe(true);
  });

  it("rejects an invalid LLM_MAX_PROMPT_TOKENS before any request", async () => {
    const { bundle } = oversizedBundle();
    const mock = createMockProvider([]);
    const env = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m", LLM_MAX_PROMPT_TOKENS: "lots" };
    await expect(investigate(bundle, QUESTION, options(mock.fetch, { env }))).rejects.toThrow(/LLM_MAX_PROMPT_TOKENS/);
    expect(mock.requests).toHaveLength(0);
  });

  it("does not retry an HTTP 413 and suggests lowering the budget", async () => {
    const { bundle } = oversizedBundle();
    const mock = createMockProvider(() => ({
      status: 413,
      body: { error: { message: "Request too large: limit 8000, requested 8324" } },
    }));
    const error = await investigate(bundle, QUESTION, options(mock.fetch)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).status).toBe(413);
    expect((error as ProviderError).message).toMatch(/max-prompt-tokens/);
    expect(mock.requests).toHaveLength(1);
  });

  it("warns on stderr with numbers only when the prompt is still over budget", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));
    const writes: string[] = [];
    const original = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: unknown) => {
      writes.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    try {
      await investigate(bundle, QUESTION, options(mock.fetch, { maxPromptTokens: 1 }));
    } finally {
      process.stderr.write = original;
    }
    const warning = writes.find((w) => w.includes("exceeds the budget of 1"));
    expect(warning).toBeDefined();
    expect(warning).not.toContain(MARKER);
  });
});

describe("completion limit (Requirement 20)", () => {
  it("sends max_tokens 2500 by default on every request", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));
    await investigate(bundle, QUESTION, options(mock.fetch));
    for (const req of mock.requests) expect((req.json as { max_tokens: number }).max_tokens).toBe(2500);
  });

  it("honours LLM_MAX_COMPLETION_TOKENS and the option, the option winning", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));
    const env = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m", LLM_MAX_COMPLETION_TOKENS: "700" };
    await investigate(bundle, QUESTION, options(mock.fetch, { env }));
    expect((mock.requests[0]!.json as { max_tokens: number }).max_tokens).toBe(700);
    await investigate(bundle, QUESTION, options(mock.fetch, { env, maxCompletionTokens: 600 }));
    expect((mock.requests[1]!.json as { max_tokens: number }).max_tokens).toBe(600);
  });

  it("rejects an invalid LLM_MAX_COMPLETION_TOKENS before any request", async () => {
    const { bundle } = oversizedBundle();
    const mock = createMockProvider([]);
    const env = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m", LLM_MAX_COMPLETION_TOKENS: "many" };
    await expect(investigate(bundle, QUESTION, options(mock.fetch, { env }))).rejects.toThrow(/LLM_MAX_COMPLETION_TOKENS/);
    expect(mock.requests).toHaveLength(0);
  });

  it("keeps prompt estimate plus max_tokens within the budget", async () => {
    const { bundle, targetId } = oversizedBundle();
    const mock = createMockProvider(() => okStep(answerFor(bundle, targetId)));
    const budget = 4500;
    const result = await investigate(bundle, QUESTION, options(mock.fetch, { maxPromptTokens: budget }));
    const body = mock.requests[0]!.json as { max_tokens: number; messages: Array<{ content: string }> };
    const chars = body.messages.reduce((n, m) => n + m.content.length, 0);
    expect(Math.ceil(chars / 3) + body.max_tokens).toBeLessThanOrEqual(budget);
    expect(result.provenance.promptTrimmed).toBe(true);
  });
});
