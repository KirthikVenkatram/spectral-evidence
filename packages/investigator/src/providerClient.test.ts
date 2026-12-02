import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BACKOFF_CAP_MS,
  MAX_RATE_LIMIT_RETRIES,
  ProviderError,
  REQUEST_TIMEOUT_MS,
  RejectedOutputError,
  createProviderClient,
  type ChatMessage,
} from "./providerClient.js";
import { createMockProvider, okStep, rateLimitStep, type MockScript } from "./testing/mockProvider.js";
import { fakeApiKey } from "./testing/fake-secrets.js";
const TEST_KEY = fakeApiKey("test");

const messages: ChatMessage[] = [
  { role: "system", content: "sys" },
  { role: "user", content: "hi" },
];

function setup(script: MockScript, over: { baseUrl?: string; apiKey?: string } = {}) {
  const mock = createMockProvider(script);
  const sleeps: number[] = [];
  const client = createProviderClient({
    fetch: mock.fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    config: {
      baseUrl: over.baseUrl ?? "https://example.test/v1",
      model: "test-model",
      apiKey: over.apiKey ?? TEST_KEY,
    },
  });
  return { mock, sleeps, client };
}

async function rejection(p: Promise<unknown>): Promise<ProviderError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ProviderError);
    return e as ProviderError;
  }
  throw new Error("expected rejection");
}

afterEach(() => {
  vi.useRealTimers();
});

describe("providerClient request shape", () => {
  it("joins the URL with and without a trailing slash", async () => {
    for (const baseUrl of ["https://example.test/v1", "https://example.test/v1/"]) {
      const { mock, client } = setup([okStep("{}")], { baseUrl });
      await client.send(messages);
      expect(mock.requests[0]?.url).toBe("https://example.test/v1/chat/completions");
    }
  });

  it("sends a POST body with model, temperature 0, max_tokens, json_object format and messages", async () => {
    const { mock, client } = setup([okStep("{}")]);
    await client.send(messages);
    const req = mock.requests[0]!;
    expect(req.method).toBe("POST");
    expect(req.json).toEqual({
      model: "test-model",
      temperature: 0,
      max_tokens: 2500,
      response_format: { type: "json_object" },
      messages,
    });
  });

  it("sends a configured max_tokens on every request, including after a 429 retry", async () => {
    const mock = createMockProvider([rateLimitStep("1"), okStep("{}")]);
    const client = createProviderClient({
      fetch: mock.fetch,
      sleep: async () => {},
      config: { baseUrl: "https://example.test/v1", model: "m", apiKey: TEST_KEY },
      maxCompletionTokens: 321,
    });
    await client.send(messages);
    expect(mock.requests.map((r) => (r.json as { max_tokens: number }).max_tokens)).toEqual([321, 321]);
  });

  it("sends Authorization when a key is set and omits it otherwise", async () => {
    const withKey = setup([okStep("{}")]);
    await withKey.client.send(messages);
    expect(withKey.mock.requests[0]?.headers.authorization).toBe(`Bearer ${TEST_KEY}`);

    const noKey = setup([okStep("{}")], { apiKey: "" });
    await noKey.client.send(messages);
    expect(noKey.mock.requests[0]?.headers).not.toHaveProperty("authorization");
  });

  it("returns only message.content and ignores reasoning fields", async () => {
    const { client } = setup([okStep("answer", { reasoning: "secret thoughts", reasoning_content: "more" })]);
    await expect(client.send(messages)).resolves.toBe("answer");
  });

  it("sends reasoning_effort only when configured", async () => {
    const mock = createMockProvider([okStep("{}"), okStep("{}")]);
    const make = (reasoningEffort?: "low" | "medium" | "high") =>
      createProviderClient({
        fetch: mock.fetch,
        sleep: async () => {},
        config: { baseUrl: "https://example.test/v1", model: "m", apiKey: TEST_KEY, ...(reasoningEffort ? { reasoningEffort } : {}) },
      });
    await make("medium").send(messages);
    await make().send(messages);
    expect((mock.requests[0]!.json as Record<string, unknown>).reasoning_effort).toBe("medium");
    expect(mock.requests[1]!.json).not.toHaveProperty("reasoning_effort");
  });
});

describe("providerClient json_validate_failed", () => {
  const jsonValidateFailed = {
    status: 400,
    body: JSON.stringify({
      error: { message: "Failed to generate JSON.", type: "invalid_request_error", code: "json_validate_failed", failed_generation: "{\"a\": " },
    }),
  };

  it("raises RejectedOutputError, not ProviderError, without echoing failed_generation", async () => {
    const { client, mock } = setup([jsonValidateFailed]);
    const err = await client.send(messages).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RejectedOutputError);
    expect(err).not.toBeInstanceOf(ProviderError);
    expect((err as Error).message).toContain("json_validate_failed");
    expect((err as Error).message).not.toContain("failed_generation");
    expect(mock.requests).toHaveLength(1);
  });

  it("keeps every other 4xx and 5xx as a ProviderError, including a 400 with another code", async () => {
    const other400 = { status: 400, body: JSON.stringify({ error: { code: "invalid_request_error", message: "bad" } }) };
    for (const step of [other400, { status: 400, body: "not json" }, { status: 401, body: "no" }, { status: 413, body: "big" }, { status: 500, body: "boom" }]) {
      const { client } = setup([step]);
      const err = await rejection(client.send(messages));
      expect(err.status).toBe(step.status);
    }
    // Same code on a non-400 status is still a provider error.
    const { client } = setup([{ status: 500, body: jsonValidateFailed.body }]);
    await rejection(client.send(messages));
  });
});

describe("providerClient errors", () => {
  it("raises ProviderError on timeout", async () => {
    vi.useFakeTimers();
    const { client } = setup([{ hang: true }]);
    const p = rejection(client.send(messages));
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
    const err = await p;
    expect(err.message).toMatch(/timed out/);
    expect(err.status).toBeUndefined();
  });

  it("raises ProviderError for a network failure", async () => {
    const { client } = setup([{ throws: new Error("ECONNREFUSED") }]);
    const err = await rejection(client.send(messages));
    expect(err.message).toContain("ECONNREFUSED");
  });

  it("raises ProviderError for a non-JSON body", async () => {
    const { client } = setup([{ status: 200, body: "<html>nope</html>" }]);
    const err = await rejection(client.send(messages));
    expect(err.message).toMatch(/non-JSON/);
  });

  it.each([
    ["no choices", {}],
    ["empty choices", { choices: [] }],
    ["no message", { choices: [{}] }],
    ["non-string content", { choices: [{ message: { content: 5 } }] }],
    ["empty content", { choices: [{ message: { content: "" } }] }],
  ])("raises ProviderError when content is missing (%s)", async (_name, body) => {
    const { client } = setup([{ status: 200, body }]);
    const err = await rejection(client.send(messages));
    expect(err.message).toMatch(/missing choices\[0\]\.message\.content/);
  });

  it.each([400, 401, 404, 500, 503])("carries HTTP status %i", async (status) => {
    const { client, sleeps } = setup([{ status, body: "boom" }]);
    const err = await rejection(client.send(messages));
    expect(err.status).toBe(status);
    expect(sleeps).toEqual([]);
  });

  it("never leaks the API key in an error message", async () => {
    const { client } = setup([{ status: 500, body: `bad key ${TEST_KEY}` }]);
    const err = await rejection(client.send(messages));
    expect(err.message).not.toContain(TEST_KEY);
  });
});

describe("providerClient 429 handling", () => {
  it("succeeds after one retry using exponential backoff", async () => {
    const { mock, sleeps, client } = setup([rateLimitStep(), okStep("done")]);
    await expect(client.send(messages)).resolves.toBe("done");
    expect(mock.requests).toHaveLength(2);
    expect(sleeps).toEqual([1000]);
  });

  it("honors Retry-After in seconds", async () => {
    const { sleeps, client } = setup([rateLimitStep("3"), okStep("done")]);
    await client.send(messages);
    expect(sleeps).toEqual([3000]);
  });

  it("caps Retry-After at 60 seconds", async () => {
    const { sleeps, client } = setup([rateLimitStep("600"), okStep("done")]);
    await client.send(messages);
    expect(sleeps).toEqual([BACKOFF_CAP_MS]);
  });

  it("raises ProviderError with status 429 after the fifth retry", async () => {
    const steps = Array.from({ length: MAX_RATE_LIMIT_RETRIES + 1 }, () => rateLimitStep());
    const { mock, sleeps, client } = setup(steps);
    const err = await rejection(client.send(messages));
    expect(err.status).toBe(429);
    expect(mock.requests).toHaveLength(MAX_RATE_LIMIT_RETRIES + 1);
    expect(sleeps).toEqual([1000, 2000, 4000, 8000, 16000]);
  });
});
