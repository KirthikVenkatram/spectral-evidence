import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as fsp from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockProvider, okStep, type MockStep, type RecordedRequest } from "../testing/mockProvider.js";
import { run, type PrecomputeDeps } from "./precomputeCommand.js";
import { fakeApiKey } from "../testing/fake-secrets.js";

// Feature: investigator, Property 5: Secrets never appear in error messages or provenance
// (precompute: stdout, stderr, thrown errors and every file in the output directory)
// **Validates: Requirements 5.1, 5.2, 5.5, 17.7**

const SENTINEL = fakeApiKey("precompute");
const AUTHORIZATION = `Bearer ${SENTINEL}`;
const QUESTION = "What killed the pod?";

const fixturePath = new URL("../../../../fixtures/captured/oom-ghost.json", import.meta.url);

/** Error body that echoes the Authorization header of the request. */
function echoError(request: RecordedRequest): MockStep {
  return {
    status: 401,
    body: `invalid credentials; received Authorization: ${request.headers["authorization"] ?? "<none>"}`,
  };
}

describe("precompute: the API key never leaks (Property 5)", () => {
  let dir: string;
  let outDir: string;
  let out: string[];
  let err: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "spectral-precompute-secrets-"));
    outDir = join(dir, "answers");
    copyFileSync(fixturePath, join(dir, "bundle.json"));
    writeFileSync(
      join(dir, "questions.json"),
      JSON.stringify({ bundles: [{ bundle: "bundle.json", questions: [QUESTION] }] }),
    );
    out = [];
    err = [];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function deps(fetchImpl: typeof fetch): PrecomputeDeps {
    return {
      fs: fsp as unknown as PrecomputeDeps["fs"],
      stdout: { write: (t) => out.push(t) },
      stderr: { write: (t) => err.push(t) },
      cwd: dir,
      fetch: fetchImpl,
      sleep: async () => {},
      clock: () => new Date("2026-01-01T00:00:00Z"),
      env: { LLM_BASE_URL: "https://llm.example.test/v1", LLM_MODEL: "test-model", LLM_API_KEY: SENTINEL },
      readEnvFile: () => undefined,
    };
  }

  function outputFiles(): string[] {
    try {
      return readdirSync(outDir).map((name) => readFileSync(join(outDir, name), "utf8"));
    } catch {
      return [];
    }
  }

  function expectNoLeak(surfaces: string[]): void {
    for (const text of surfaces) {
      expect(text).not.toContain(SENTINEL);
      expect(text).not.toContain(AUTHORIZATION);
    }
  }

  const argv = () => ["--manifest", "questions.json", "--out", "answers", "--min-interval-ms", "0"];

  it("leaks nothing on a successful run whose model output echoes the key", async () => {
    const mock = createMockProvider((request) =>
      okStep(`Authorization: ${request.headers["authorization"] ?? ""} key=${SENTINEL}`),
    );
    const code = await run(argv(), deps(mock.fetch));

    expect(code).toBe(0);
    expect(mock.requests.length).toBeGreaterThan(0);
    for (const request of mock.requests) {
      expect(request.headers["authorization"]).toBe(AUTHORIZATION);
      expect(request.bodyText ?? "").not.toContain(SENTINEL);
    }
    const files = outputFiles();
    expect(files.length).toBeGreaterThan(1); // answers plus index.json
    expect(readdirSync(outDir)).toContain("index.json");
    expectNoLeak([out.join(""), err.join(""), ...files]);
  });

  it("leaks nothing when the first run fails with an error body that echoes the Authorization header", async () => {
    const mock = createMockProvider(echoError);
    let thrown: unknown;
    let code: number | undefined;
    try {
      code = await run(argv(), deps(mock.fetch));
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBeUndefined();
    expect(code).not.toBe(0);
    expect(mock.requests[0]?.headers["authorization"]).toBe(AUTHORIZATION);
    expect(err.join("")).toContain("Precompute stopped");
    expect(readdirSync(outDir)).toContain("index.json");
    expectNoLeak([out.join(""), err.join(""), ...outputFiles()]);
  });

  it("leaks nothing when a provider error follows written answers", async () => {
    const mock = createMockProvider((request, index) => (index < 2 ? okStep("not json") : echoError(request)));
    let thrown: unknown;
    let code: number | undefined;
    try {
      code = await run(argv(), deps(mock.fetch));
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBeUndefined();
    expect(code).not.toBe(0);
    const names = readdirSync(outDir);
    expect(names).toContain("index.json");
    expect(names.some((n) => n.endsWith(".full.json"))).toBe(true);
    expectNoLeak([out.join(""), err.join(""), ...outputFiles()]);
  });

  it("leaks nothing when a network failure message contains the header", async () => {
    const mock = createMockProvider(() => ({ throws: new Error(`socket hang up; Authorization: ${AUTHORIZATION}`) }));
    let thrown: unknown;
    let code: number | undefined;
    try {
      code = await run(argv(), deps(mock.fetch));
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBeUndefined();
    expect(code).not.toBe(0);
    expectNoLeak([out.join(""), err.join(""), ...outputFiles()]);
  });
});
