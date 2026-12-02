import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as nodeFs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockProvider, okStep } from "../testing/mockProvider.js";
import { run as runInvestigate } from "./investigateCommand.js";
import { DEFAULT_MIN_INTERVAL_MS, run as runPrecompute, type PrecomputeFs } from "./precomputeCommand.js";

const fixturePath = resolve(fileURLToPath(new URL("../../../../", import.meta.url)), "fixtures/captured/oom-ghost.json");
const QUESTION = "What killed this pod?";
const env = { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "mock-model" };
const silentBody = JSON.stringify({ question: QUESTION, verdict: "SILENT", claims: [], cannotEstablish: [], silent: true });

const realFs: PrecomputeFs = {
  readFile: (p) => nodeFs.readFile(p, "utf8"),
  writeFile: (p, d) => nodeFs.writeFile(p, d),
  mkdir: (p, o) => nodeFs.mkdir(p, o),
  rename: (a, b) => nodeFs.rename(a, b),
  readdir: (p) => nodeFs.readdir(p),
  rm: (p, o) => nodeFs.rm(p, o),
};

describe("--max-prompt-tokens on investigate", () => {
  it.each(["abc", "0", "-5", "1.5", ""])("rejects %j with a usage error and sends no request", async (value) => {
    const mock = createMockProvider([]);
    const err: string[] = [];
    const code = await runInvestigate(["--bundle", fixturePath, "--question", QUESTION, `--max-prompt-tokens=${value}`], {
      fetch: mock.fetch,
      env,
      readEnvFile: () => undefined,
      readFile: (p) => readFileSync(p, "utf8"),
      writeFile: () => {},
      stdout: () => {},
      stderr: (t) => void err.push(t),
    });
    expect(code).toBe(2);
    expect(err.join("")).toContain("--max-prompt-tokens must be a positive integer");
    expect(mock.requests).toHaveLength(0);
  });

  it("passes a valid value to investigate", async () => {
    const mock = createMockProvider(() => okStep(silentBody));
    const out: string[] = [];
    const code = await runInvestigate(["--bundle", fixturePath, "--question", QUESTION, "--max-prompt-tokens", "1"], {
      fetch: mock.fetch,
      clock: () => new Date("2026-01-01T00:00:00Z"),
      sleep: async () => {},
      env,
      readEnvFile: () => undefined,
      readFile: (p) => readFileSync(p, "utf8"),
      writeFile: () => {},
      stdout: (t) => void out.push(t),
      stderr: () => {},
    });
    expect(code).toBe(0);
    // A budget of 1 token forces every uncited item to a stub, so provenance says so.
    const result = JSON.parse(out.join(""));
    expect(result.provenance.promptTrimmed).toBe(true);
    expect(result.provenance.trimmedEvidenceIds.length).toBeGreaterThan(0);
  });
});

describe("precompute budget and pacing options", () => {
  let dir: string;
  let manifestPath: string;
  let outDir: string;
  let err: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "precompute-budget-"));
    outDir = join(dir, "out");
    manifestPath = join(dir, "questions.json");
    writeFileSync(manifestPath, JSON.stringify({ bundles: [{ bundle: fixturePath, questions: [QUESTION] }] }));
    err = "";
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const baseDeps = (mock: ReturnType<typeof createMockProvider>, sleep: (ms: number) => Promise<void>) => ({
    fs: realFs,
    stdout: { write: () => true },
    stderr: { write: (t: string) => void (err += t) },
    cwd: dir,
    fetch: mock.fetch,
    clock: () => new Date("2026-01-01T00:00:00Z"),
    sleep,
    env,
    readEnvFile: () => undefined,
  });

  it("defaults the minimum interval to 45000 ms", async () => {
    expect(DEFAULT_MIN_INTERVAL_MS).toBe(45000);
    const waits: number[] = [];
    const mock = createMockProvider(() => okStep(silentBody));
    const code = await runPrecompute(["--manifest", manifestPath, "--out", outDir], baseDeps(mock, async (ms) => void waits.push(ms)));
    expect(code).toBe(0);
    expect(mock.requests.length).toBeGreaterThan(1);
    // The clock is frozen, so every request after the first waits the full interval.
    expect(waits).toEqual(Array(mock.requests.length - 1).fill(45000));
  });

  it.each(["abc", "0", "-1"])("rejects --max-prompt-tokens %s before any request", async (value) => {
    const mock = createMockProvider([]);
    const code = await runPrecompute(
      ["--manifest", manifestPath, "--out", outDir, `--max-prompt-tokens=${value}`],
      baseDeps(mock, async () => {}),
    );
    expect(code).toBe(2);
    expect(err).toContain("--max-prompt-tokens must be a positive integer");
    expect(mock.requests).toHaveLength(0);
  });

  it("records promptTrimmed in the written files when the budget is tight", async () => {
    const mock = createMockProvider(() => okStep(silentBody));
    const code = await runPrecompute(
      ["--manifest", manifestPath, "--out", outDir, "--min-interval-ms", "0", "--max-prompt-tokens", "1"],
      baseDeps(mock, async () => {}),
    );
    expect(code).toBe(0);
    const names = (await nodeFs.readdir(outDir)).filter((n) => n.endsWith(".full.json"));
    expect(names).toHaveLength(1);
    const record = JSON.parse(readFileSync(join(outDir, names[0]!), "utf8"));
    expect(record.provenance.promptTrimmed).toBe(true);
    expect(record.provenance.trimmedEvidenceIds.length).toBeGreaterThan(0);
  });
});
