import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { LlmConfig } from "./config.js";
import { createProviderClient, ProviderError } from "./providerClient.js";
import { createMockProvider, okStep, rateLimitStep, type MockStep } from "./testing/mockProvider.js";

const config = { baseUrl: "https://llm.example.test/v1", model: "test-model", apiKey: "test-key" } as LlmConfig;
const CAP_MS = 60_000;

// Feature: investigator, Property 4: Rate-limit backoff follows the specified schedule and never exceeds five retries
describe("Feature: investigator, Property 4: Rate-limit backoff follows the specified schedule and never exceeds five retries", () => {
  // Each 429 optionally carries a Retry-After value in whole seconds (0..300).
  const retryAfterArb = fc.option(fc.integer({ min: 0, max: 300 }), { nil: undefined });

  /**
   * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**
   */
  it("waits per schedule, retries at most five times, and fails with status 429 on the sixth 429", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(retryAfterArb, { minLength: 0, maxLength: 6 }),
        async (rateLimits) => {
          const sixth = rateLimits.length === 6;
          const steps: MockStep[] = rateLimits.map((ra) =>
            rateLimitStep(ra === undefined ? undefined : String(ra)),
          );
          if (!sixth) steps.push(okStep("{}"));

          const mock = createMockProvider(steps);
          const sleeps: number[] = [];
          const client = createProviderClient({
            fetch: mock.fetch,
            sleep: async (ms) => {
              sleeps.push(ms);
            },
            config,
          });

          let result: string | undefined;
          let error: unknown;
          try {
            result = await client.send([{ role: "user", content: "q" }]);
          } catch (err) {
            error = err;
          }

          // Retries are counted as 429-driven re-sends, never as Attempts.
          const expectedRetries = Math.min(rateLimits.length, 5);
          expect(sleeps).toHaveLength(expectedRetries);
          expect(mock.requests).toHaveLength(expectedRetries + 1);
          expect(sleeps.length).toBeLessThanOrEqual(5);

          for (let i = 0; i < sleeps.length; i++) {
            const ra = rateLimits[i];
            const wait = sleeps[i] as number;
            expect(wait).toBeLessThanOrEqual(CAP_MS);
            if (ra !== undefined) {
              expect(wait).toBeGreaterThanOrEqual(Math.min(ra * 1000, CAP_MS));
            } else {
              expect(wait).toBe(Math.min(1000 * 2 ** i, CAP_MS));
            }
          }

          if (sixth) {
            expect(result).toBeUndefined();
            expect(error).toBeInstanceOf(ProviderError);
            expect((error as ProviderError).status).toBe(429);
          } else {
            expect(error).toBeUndefined();
            expect(result).toBe("{}");
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
