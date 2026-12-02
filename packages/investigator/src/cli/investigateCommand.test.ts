import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { classify } from "@spectral/classifier";
import { parseBundle, type Claim, type EvidenceBundle } from "@spectral/schema";
import { INVESTIGATE_USAGE, run, type InvestigateCommandDeps } from "./investigateCommand.js";
import { createMockProvider, okStep, type MockProvider, type MockScript } from "../testing/mockProvider.js";

const fixturePath = resolve(fileURLToPath(new URL("../../../../", import.meta.url)), "fixtures/captured/oom-ghost.json");
const fixtureText = readFileSync(fixturePath, "utf8");
const bundle: EvidenceBundle = (() => {
  const result = parseBundle(JSON.parse(fixtureText));
  if (!result.success) throw new Error("fixture failed to parse");
  return result.data;
})();
const QUESTION = "What killed this pod?";
const BUNDLE_PATH = "bundle.json";

function validAnswerJson(): string {
  const findings = classify(bundle);
  const source = findings.claims[0]!;
  const claim: Claim = {
    id: "C1",
    text: "The cited evidence supports this.",
    level: "hypothesis",
    citations: [source.citations[0]!],
  };
  return JSON.stringify({ question: QUESTION, verdict: findings.verdict, claims: [claim], cannotEstablish: [], silent: false });
}

type Harness = {
  deps: InvestigateCommandDeps;
  mock: MockProvider;
  out: string[];
  err: string[];
  written: Map<string, string>;
};

function harness(
  script: MockScript,
  files: Record<string, string | Error> = { [BUNDLE_PATH]: fixtureText },
  env: Record<string, string | undefined> = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "mock-model" },
): Harness {
  const mock = createMockProvider(script);
  const out: string[] = [];
  const err: string[] = [];
  const written = new Map<string, string>();
  const deps: InvestigateCommandDeps = {
    fetch: mock.fetch,
    clock: () => new Date("2026-01-01T00:00:00Z"),
    sleep: async () => {},
    env,
    readEnvFile: () => undefined,
    readFile: (path) => {
      const entry = files[path];
      if (entry === undefined) throw new Error(`ENOENT: ${path}`);
      if (entry instanceof Error) throw entry;
      return entry;
    },
    writeFile: (path, content) => void written.set(path, content),
    stdout: (t) => void out.push(t),
    stderr: (t) => void err.push(t),
  };
  return { deps, mock, out, err, written };
}

describe("investigate command", () => {
  it("prints the result JSON to stdout and exits 0", async () => {
    const h = harness([okStep(validAnswerJson())]);
    const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION], h.deps);
    expect(code).toBe(0);
    const parsed = JSON.parse(h.out.join(""));
    expect(parsed.answer.silent).toBe(false);
    expect(parsed.provenance.attempts).toBe(1);
    expect(h.err).toEqual([]);
    expect(h.written.size).toBe(0);
    expect(h.mock.requests).toHaveLength(1);
  });

  it("writes JSON to --out and prints only the path", async () => {
    const h = harness([okStep(validAnswerJson())]);
    const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION, "--out", "result.json"], h.deps);
    expect(code).toBe(0);
    expect(h.out.join("")).toBe("result.json\n");
    expect(JSON.parse(h.written.get("result.json")!).answer.question).toBe(QUESTION);
  });

  it("exits 0 with a Silent_Answer after two invalid model outputs", async () => {
    const h = harness([okStep("not json"), okStep("still not json")]);
    const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION], h.deps);
    expect(code).toBe(0);
    const parsed = JSON.parse(h.out.join(""));
    expect(parsed.answer.silent).toBe(true);
    expect(parsed.answer.verdict).toBe("SILENT");
    expect(parsed.provenance.attempts).toBe(2);
    expect(h.mock.requests).toHaveLength(2);
  });

  describe("pre-flight failures send no request", () => {
    const cases: Array<[string, string[], Record<string, string | Error>, RegExp?]> = [
      ["missing --bundle", ["--question", QUESTION], { [BUNDLE_PATH]: fixtureText }, /--bundle/],
      ["missing --question", ["--bundle", BUNDLE_PATH], { [BUNDLE_PATH]: fixtureText }, /--question/],
      ["no flags", [], { [BUNDLE_PATH]: fixtureText }],
    ];
    it.each(cases)("%s exits 2 with usage", async (_name, argv, files, pattern) => {
      const h = harness([], files);
      const code = await run(argv, h.deps);
      expect(code).toBe(2);
      const stderr = h.err.join("");
      expect(stderr).toContain(INVESTIGATE_USAGE);
      if (pattern) expect(stderr).toMatch(pattern);
      expect(h.out).toEqual([]);
      expect(h.mock.requests).toHaveLength(0);
    });

    it("unknown option exits 2 with usage", async () => {
      const h = harness([]);
      const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION, "--bogus", "x"], h.deps);
      expect(code).toBe(2);
      expect(h.err.join("")).toContain(INVESTIGATE_USAGE);
      expect(h.mock.requests).toHaveLength(0);
    });

    it("unreadable file exits non-zero naming the file", async () => {
      const h = harness([], { [BUNDLE_PATH]: new Error("EACCES: permission denied") });
      const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION], h.deps);
      expect(code).not.toBe(0);
      expect(h.err.join("")).toContain(BUNDLE_PATH);
      expect(h.out).toEqual([]);
      expect(h.mock.requests).toHaveLength(0);
    });

    it("non-JSON file exits non-zero", async () => {
      const h = harness([], { [BUNDLE_PATH]: "this is { not json" });
      const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION], h.deps);
      expect(code).not.toBe(0);
      expect(h.err.join("")).toMatch(/not valid JSON/);
      expect(h.mock.requests).toHaveLength(0);
    });

    it("bundle failing parseBundle exits non-zero listing failing paths", async () => {
      const broken = JSON.stringify({ ...bundle, evidence: "nope" });
      const h = harness([], { [BUNDLE_PATH]: broken });
      const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION], h.deps);
      expect(code).not.toBe(0);
      const stderr = h.err.join("");
      expect(stderr).toMatch(/not a valid evidence bundle/);
      expect(stderr).toContain("evidence");
      expect(h.out).toEqual([]);
      expect(h.mock.requests).toHaveLength(0);
    });
  });

  it("configuration error exits non-zero without a request or stdout output", async () => {
    // Remote default host with no API key.
    const h = harness([], { [BUNDLE_PATH]: fixtureText }, {});
    const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION], h.deps);
    expect(code).not.toBe(0);
    expect(h.err.join("")).toMatch(/LLM_API_KEY/);
    expect(h.out).toEqual([]);
    expect(h.mock.requests).toHaveLength(0);
  });

  it("provider error exits non-zero, reports on stderr and writes nothing", async () => {
    const h = harness([{ status: 500, body: "boom" }]);
    const code = await run(["--bundle", BUNDLE_PATH, "--question", QUESTION, "--out", "result.json"], h.deps);
    expect(code).not.toBe(0);
    expect(h.err.join("")).toContain("500");
    expect(h.out).toEqual([]);
    expect(h.written.size).toBe(0);
    expect(h.mock.requests).toHaveLength(1);
  });
});
