import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createProviderClient, MAX_BODY_CHARS, ProviderError } from "./providerClient.js";
import { createMockProvider, type MockStep } from "./testing/mockProvider.js";

// Feature: investigator, Property 5: Secrets never appear in error messages or provenance
// (error-message half: the key and `Authorization: Bearer <key>` never appear in ProviderError
// messages, and embedded bodies are capped at 200 characters)
// **Validates: Requirements 5.3, 5.4**

const KEY_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.~+/=".split("");

/** Non-empty key without JSON structural characters. The `sk-` prefix keeps it from matching fixed message text. */
const apiKeyArb = fc
  .array(fc.constantFrom(...KEY_CHARS), { minLength: 6, maxLength: 48 })
  .map((chars) => `sk-${chars.join("")}`);

/** Filler that appears in no fixed message text, so its occurrences in an error message are countable. */
const FILLER = "Z";

type Kind = "http" | "nonjson" | "nocontent" | "ratelimit" | "network";

const scenarioArb = fc.record({
  apiKey: apiKeyArb,
  kind: fc.constantFrom<Kind>("http", "nonjson", "nocontent", "ratelimit", "network"),
  status: fc.constantFrom(400, 401, 403, 404, 500, 502, 503),
  /** Filler before the echoed secret; places the key before, across or after the 200-char cut. */
  padding: fc.integer({ min: 0, max: 400 }),
  echoAs: fc.constantFrom("key", "bearer", "header", "both"),
  trailing: fc.integer({ min: 0, max: 300 }),
});

function buildEcho(apiKey: string, echoAs: string): string {
  switch (echoAs) {
    case "key":
      return apiKey;
    case "bearer":
      return `Bearer ${apiKey}`;
    case "header":
      return `Authorization: Bearer ${apiKey}`;
    default:
      return `Authorization: Bearer ${apiKey} key=${apiKey}`;
  }
}

describe("Property 5 (error-message half): secrets never appear in ProviderError messages", () => {
  it("never contains the key or `Authorization: Bearer <key>`, and caps embedded bodies at 200 chars", async () => {
    await fc.assert(
      fc.asyncProperty(scenarioArb, async (s) => {
        const text = `${FILLER.repeat(s.padding)}${buildEcho(s.apiKey, s.echoAs)}${FILLER.repeat(s.trailing)}`;

        let step: MockStep;
        switch (s.kind) {
          case "http":
            step = { status: s.status, body: text };
            break;
          case "nonjson":
            step = { status: 200, body: text };
            break;
          case "nocontent":
            step = { status: 200, body: { choices: [], echo: text } };
            break;
          case "ratelimit":
            step = { status: 429, body: text };
            break;
          default:
            step = { throws: new Error(`connect failed ${text}`) };
        }

        const mock = createMockProvider(() => step);
        const client = createProviderClient({
          fetch: mock.fetch,
          sleep: async () => {},
          config: { baseUrl: "https://llm.example.test/v1", model: "m", apiKey: s.apiKey },
        });

        let caught: unknown;
        try {
          await client.send([{ role: "user", content: "hi" }]);
        } catch (err) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(ProviderError);
        const message = (caught as ProviderError).message;
        expect(message).not.toContain(s.apiKey);
        expect(message).not.toContain(`Bearer ${s.apiKey}`);
        expect(message).not.toContain(`Authorization: Bearer ${s.apiKey}`);
        // Embedded body text is capped.
        const fillerCount = message.split(FILLER).length - 1;
        expect(fillerCount).toBeLessThanOrEqual(MAX_BODY_CHARS);
      }),
      { numRuns: 200 },
    );
  });
});
