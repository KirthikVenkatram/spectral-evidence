import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { investigate } from "./investigate.js";
import { ProviderError } from "./providerClient.js";
import { createMockProvider, okStep, type MockStep, type RecordedRequest } from "./testing/mockProvider.js";
import { fakeApiKey } from "./testing/fake-secrets.js";

// Feature: investigator, Property 5: Secrets never appear in error messages or provenance
// (provenance half: providerHost holds only host and port, even when baseUrl has user info, a path or a query)
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 12.3, 17.7**

const SENTINEL = fakeApiKey("sentinel");
const USER_INFO_PASSWORD = "pw-SENTINEL-userinfo-91c2";
const QUERY_SECRET = "qs-SENTINEL-query-44d8";
const QUESTION = "What killed the pod?";

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);

function loadBundle(): EvidenceBundle {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  return parsed.data;
}

function envFor(baseUrl: string): NodeJS.ProcessEnv {
  return { LLM_BASE_URL: baseUrl, LLM_MODEL: "test-model", LLM_API_KEY: SENTINEL };
}

const noEnvFile = (): string | undefined => undefined;

/** Echoes the Authorization header of the request in an error body. */
function echoAuthorization(status: number): (request: RecordedRequest) => MockStep {
  return (request) => ({
    status,
    body: `invalid credentials; received Authorization: ${request.headers["authorization"] ?? "<none>"}`,
  });
}

describe("investigate: the API key never leaks (Property 5)", () => {
  let out: string[];
  let err: string[];
  let workDir: string;

  beforeEach(() => {
    out = [];
    err = [];
    workDir = mkdtempSync(join(tmpdir(), "spectral-secrets-"));
    vi.spyOn(process.stdout, "write").mockImplementation(((chunk: unknown) => {
      out.push(String(chunk));
      return true;
    }) as typeof process.stdout.write);
    vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown) => {
      err.push(String(chunk));
      return true;
    }) as typeof process.stderr.write);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(workDir, { recursive: true, force: true });
  });

  const authorizationValue = `Bearer ${SENTINEL}`;

  function expectNoLeak(surfaces: string[]): void {
    for (const text of surfaces) {
      expect(text).not.toContain(SENTINEL);
      expect(text).not.toContain(authorizationValue);
    }
  }

  it("sends the key only in the Authorization header", async () => {
    const mock = createMockProvider(() => okStep("not json"));
    await investigate(loadBundle(), QUESTION, {
      fetch: mock.fetch,
      sleep: async () => {},
      clock: () => new Date("2026-01-01T00:00:00Z"),
      env: envFor("https://llm.example.test/v1"),
      readEnvFile: noEnvFile,
    });
    expect(mock.requests.length).toBeGreaterThan(0);
    for (const request of mock.requests) {
      expect(request.headers["authorization"]).toBe(authorizationValue);
      expect(request.bodyText ?? "").not.toContain(SENTINEL);
    }
  });

  it("does not leak into stdout, stderr, the Provenance or a written file when the model output echoes the key", async () => {
    const mock = createMockProvider((request) =>
      okStep(`Authorization: ${request.headers["authorization"] ?? ""} key=${SENTINEL}`),
    );
    const result = await investigate(loadBundle(), QUESTION, {
      fetch: mock.fetch,
      sleep: async () => {},
      clock: () => new Date("2026-01-01T00:00:00Z"),
      env: envFor("https://llm.example.test/v1"),
      readEnvFile: noEnvFile,
    });
    const file = join(workDir, "result.json");
    writeFileSync(file, JSON.stringify(result, null, 2));

    expect(result.answer.silent).toBe(true);
    const written = readdirSync(workDir).map((name) => readFileSync(join(workDir, name), "utf8"));
    expectNoLeak([out.join(""), err.join(""), JSON.stringify(result.provenance), JSON.stringify(result), ...written]);
  });

  it.each([401, 403, 500])(
    "does not leak when a %i error body echoes the Authorization header",
    async (status) => {
      const mock = createMockProvider(echoAuthorization(status));
      let caught: unknown;
      try {
        await investigate(loadBundle(), QUESTION, {
          fetch: mock.fetch,
          sleep: async () => {},
          clock: () => new Date("2026-01-01T00:00:00Z"),
          env: envFor("https://llm.example.test/v1"),
          readEnvFile: noEnvFile,
        });
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(ProviderError);
      const error = caught as ProviderError;
      // The mock really did receive and echo the header.
      expect(mock.requests[0]?.headers["authorization"]).toBe(authorizationValue);
      expectNoLeak([error.message, String(error.stack ?? "").split("\n")[0] ?? "", out.join(""), err.join("")]);
      expect(readdirSync(workDir)).toEqual([]);
    },
  );

  it("does not leak when a 429 body echoes the Authorization header on every retry", async () => {
    const mock = createMockProvider(echoAuthorization(429));
    let caught: unknown;
    try {
      await investigate(loadBundle(), QUESTION, {
        fetch: mock.fetch,
        sleep: async () => {},
        env: envFor("https://llm.example.test/v1"),
        readEnvFile: noEnvFile,
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ProviderError);
    expectNoLeak([(caught as ProviderError).message, out.join(""), err.join("")]);
  });

  it("does not leak when the network call itself fails with a message containing the header", async () => {
    const mock = createMockProvider(() => ({ throws: new Error(`socket hang up; Authorization: ${authorizationValue}`) }));
    let caught: unknown;
    try {
      await investigate(loadBundle(), QUESTION, {
        fetch: mock.fetch,
        sleep: async () => {},
        env: envFor("https://llm.example.test/v1"),
        readEnvFile: noEnvFile,
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ProviderError);
    expectNoLeak([(caught as ProviderError).message, out.join(""), err.join("")]);
  });

  it("does not leak through configuration errors", async () => {
    const mock = createMockProvider(() => okStep("{}"));
    let caught: unknown;
    try {
      await investigate(loadBundle(), QUESTION, {
        fetch: mock.fetch,
        env: envFor(`ftp://u:${USER_INFO_PASSWORD}@llm.example.test/v1`),
        readEnvFile: noEnvFile,
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(Error);
    const message = (caught as Error).message;
    expectNoLeak([message, out.join(""), err.join("")]);
    expect(message).not.toContain(USER_INFO_PASSWORD);
    expect(mock.requests).toHaveLength(0);
  });
});

describe("investigate: Provenance.providerHost holds only host and port (Property 5)", () => {
  const cases: Array<{ name: string; baseUrl: string; host: string }> = [
    { name: "plain https", baseUrl: "https://llm.example.test/v1", host: "llm.example.test" },
    { name: "explicit port", baseUrl: "https://llm.example.test:8443/v1", host: "llm.example.test:8443" },
    {
      name: "user info",
      baseUrl: `https://user:${USER_INFO_PASSWORD}@llm.example.test:8443/v1`,
      host: "llm.example.test:8443",
    },
    { name: "path", baseUrl: "https://llm.example.test:8443/openai/v1/deep/path", host: "llm.example.test:8443" },
    {
      name: "query",
      baseUrl: `https://llm.example.test:8443/v1?token=${QUERY_SECRET}&x=1`,
      host: "llm.example.test:8443",
    },
    {
      name: "user info, path and query together",
      baseUrl: `http://user:${USER_INFO_PASSWORD}@localhost:11434/v1/x?token=${QUERY_SECRET}`,
      host: "localhost:11434",
    },
  ];

  it.each(cases)("$name", async ({ baseUrl, host }) => {
    const mock = createMockProvider(() => okStep("not json"));
    const result = await investigate(loadBundle(), QUESTION, {
      fetch: mock.fetch,
      sleep: async () => {},
      clock: () => new Date("2026-01-01T00:00:00Z"),
      env: envFor(baseUrl),
      readEnvFile: noEnvFile,
    });
    const { providerHost } = result.provenance;
    expect(providerHost).toBe(host);
    expect(providerHost).not.toMatch(/[/?@#]/);
    const serialized = JSON.stringify(result);
    for (const secret of [SENTINEL, USER_INFO_PASSWORD, QUERY_SECRET]) {
      expect(serialized).not.toContain(secret);
    }
  });
});
