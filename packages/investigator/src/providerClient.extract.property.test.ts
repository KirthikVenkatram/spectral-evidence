import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { LlmConfig } from "./config.js";
import { createProviderClient } from "./providerClient.js";
import { chatCompletionBody, createMockProvider } from "./testing/mockProvider.js";

// Feature: investigator, Property 3: Model_Output extraction ignores every field but the message content
// **Validates: Requirements 3.4, 3.5**

const config: LlmConfig = {
  baseUrl: "https://llm.example.test/v1",
  model: "test-model",
  apiKey: "test-key-not-a-secret",
} as LlmConfig;

const jsonValue = fc.jsonValue();

/** Extra fields that never collide with the fields the client reads. */
const topLevelExtras = fc
  .dictionary(fc.string({ minLength: 1, maxLength: 12 }), jsonValue, { maxKeys: 6 })
  .map((d) => {
    const { choices: _choices, ...rest } = d;
    return rest;
  });

const messageExtras = fc
  .dictionary(fc.string({ minLength: 1, maxLength: 12 }), jsonValue, { maxKeys: 6 })
  .chain((d) =>
    fc
      .record({
        reasoning: fc.option(fc.string(), { nil: undefined }),
        reasoning_content: fc.option(fc.string(), { nil: undefined }),
      })
      .map((r) => {
        const { content: _content, ...rest } = d;
        const out: Record<string, unknown> = { ...rest };
        if (r.reasoning !== undefined) out.reasoning = r.reasoning;
        if (r.reasoning_content !== undefined) out.reasoning_content = r.reasoning_content;
        return out;
      }),
  );

const choiceExtras = fc
  .dictionary(fc.string({ minLength: 1, maxLength: 12 }), jsonValue, { maxKeys: 4 })
  .map((d) => {
    const { message: _message, ...rest } = d;
    return rest;
  });

const content = fc.string({ minLength: 1, maxLength: 200 });

describe("Property 3: Model_Output extraction ignores every field but the message content", () => {
  it("returns exactly choices[0].message.content whatever other fields are present", async () => {
    await fc.assert(
      fc.asyncProperty(content, topLevelExtras, messageExtras, choiceExtras, async (text, top, msg, choice) => {
        const base = chatCompletionBody(text, msg) as { choices: Array<Record<string, unknown>> };
        const body = { ...top, choices: [{ ...choice, ...base.choices[0] }] };
        const provider = createMockProvider([{ status: 200, body }]);
        const client = createProviderClient({ fetch: provider.fetch, sleep: async () => {}, config });
        const result = await client.send([{ role: "user", content: "q" }]);
        expect(result).toBe(text);
        expect(provider.requests).toHaveLength(1);
      }),
      { numRuns: 100 },
    );
  });

  it("ignores reasoning text even when it looks like valid output", async () => {
    await fc.assert(
      fc.asyncProperty(content, content, async (text, reasoning) => {
        const body = chatCompletionBody(text, { reasoning, reasoning_content: reasoning });
        const provider = createMockProvider([{ status: 200, body }]);
        const client = createProviderClient({ fetch: provider.fetch, sleep: async () => {}, config });
        expect(await client.send([{ role: "user", content: "q" }])).toBe(text);
      }),
      { numRuns: 100 },
    );
  });

  it("does not fall back to reasoning fields when content is missing", async () => {
    await fc.assert(
      fc.asyncProperty(content, async (reasoning) => {
        const body = {
          choices: [{ message: { role: "assistant", reasoning, reasoning_content: reasoning } }],
        };
        const provider = createMockProvider([{ status: 200, body }]);
        const client = createProviderClient({ fetch: provider.fetch, sleep: async () => {}, config });
        await expect(client.send([{ role: "user", content: "q" }])).rejects.toMatchObject({
          name: "ProviderError",
        });
      }),
      { numRuns: 100 },
    );
  });
});
