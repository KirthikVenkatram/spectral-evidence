import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import * as nodeFs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { classify } from "@spectral/classifier";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import { createMockProvider, okStep, type MockProvider, type MockScript } from "../testing/mockProvider.js";
import { run, questionHash, type PrecomputeDeps, type PrecomputeFs } from "./precomputeCommand.js";

const capturedDir = resolve(fileURLToPath(new URL("../../../../", import.meta.url)), "fixtures/captured");
const Q1 = "What killed this pod?";
const Q2 = "Why did it restart?";

const silentBody = (q: string): string =>
  JSON.stringify({ question: q, verdict: "SILENT", claims: [], cannotEstablish: [], silent: true });
const silentScript: MockScript = (req) => {
  const q = JSON.stringify(req.json).includes(Q2) ? Q2 : Q1;
  return okStep(silentBody(q));
};

const realFs: PrecomputeFs = {
  readFile: (p) => nodeFs.readFile(p, "utf8"),
  writeFile: (p, d) => nodeFs.writeFile(p, d),
  mkdir: (p, o) => nodeFs.mkdir(p, o),
  rename: (a, b) => nodeFs.rename(a, b),
  readdir: (p) => nodeFs.readdir(p),
  rm: (p, o) => nodeFs.rm(p, o),
};

let dir: string;
let outDir: string;
let manifestPath: string;
let bundle: EvidenceBundle;
let stdout: string;
let stderr: string;

function loadBundle(file: string): EvidenceBundle {
  const r = parseBundle(JSON.parse(readFileSync(resolve(capturedDir, file), "utf8")));
  if (!r.success) throw new Error(`${file} failed to parse`);
  return r.data;
}

function citedIds(b: EvidenceBundle): string[] {
  const ids = new Set<string>();
  for (const c of classify(b).claims) for (const ci of c.citations) ids.add(ci.evidenceId);
  return [...ids].sort();
}

function writeManifest(questions: string[] = [Q1]): void {
  writeFileSync(manifestPath, JSON.stringify({ bundles: [{ bundle: join(dir, "bundle.json"), questions }] }));
}

function deps(mock: MockProvider, extra: Partial<PrecomputeDeps> = {}): PrecomputeDeps {
  return {
    fs: realFs,
    stdout: { write: (t) => void (stdout += t) },
    stderr: { write: (t) => void (stderr += t) },
    cwd: dir,
    fetch: mock.fetch,
    clock: () => new Date("2026-01-01T00:00:00Z"),
    sleep: async () => {},
    env: { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "mock-model" },
    readEnvFile: () => undefined,
    ...extra,
  };
}

const args = (extra: string[] = []): string[] => ["--manifest", manifestPath, "--out", outDir, "--min-interval-ms", "0", ...extra];
const files = (): string[] => readdirSync(outDir).sort();
const sha = (p: string): string => createHash("sha256").update(readFileSync(p)).digest("hex");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "precompute-test-"));
  outDir = join(dir, "out");
  manifestPath = join(dir, "questions.json");
  bundle = loadBundle("oom-ghost.json");
  writeFileSync(join(dir, "bundle.json"), JSON.stringify(bundle));
  writeManifest();
  stdout = "";
  stderr = "";
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("precompute file names and variant set", () => {
  it("writes one full file and one variant per cited evidence ID, plus index.json", async () => {
    const ids = citedIds(bundle);
    expect(ids.length).toBeGreaterThan(0);
    const mock = createMockProvider(silentScript);
    const code = await run(args(), deps(mock));
    expect(code).toBe(0);
    const h = questionHash(Q1);
    expect(h).toMatch(/^[0-9a-f]{12}$/);
    expect(h).toBe(createHash("sha256").update(Q1, "utf8").digest("hex").slice(0, 12));
    const expected = [
      `${bundle.bundleId}.${h}.full.json`,
      ...ids.map((id) => `${bundle.bundleId}.${h}.without-${id}.json`),
      "index.json",
    ].sort();
    expect(files()).toEqual(expected);
    expect(mock.requests).toHaveLength(ids.length + 1);
    expect(stdout).toContain(`${ids.length + 1} written, 0 skipped, ${ids.length + 1} silent`);
  });

  it("processes variants in ascending evidence ID order", async () => {
    const mock = createMockProvider(silentScript);
    await run(args(), deps(mock));
    const ids = citedIds(bundle);
    // Each variant request's prompt omits exactly its removed evidence; the first request is the full bundle.
    expect(mock.requests[0]!.bodyText).toContain(ids[0]!);
    const records = ids.map((id) =>
      JSON.parse(readFileSync(join(outDir, `${bundle.bundleId}.${questionHash(Q1)}.without-${id}.json`), "utf8")),
    );
    expect(records.map((r) => r.removedEvidenceId)).toEqual(ids);
  });
});

describe("precompute resumability", () => {
  it("skips existing files without a request and leaves their bytes unchanged", async () => {
    const first = createMockProvider(silentScript);
    await run(args(), deps(first));
    const before = Object.fromEntries(files().map((f) => [f, sha(join(outDir, f))]));

    const second = createMockProvider([]);
    stdout = "";
    const code = await run(args(), deps(second));
    expect(code).toBe(0);
    expect(second.requests).toHaveLength(0);
    expect(Object.fromEntries(files().map((f) => [f, sha(join(outDir, f))]))).toEqual(before);
    expect(stdout).toContain("0 written");
    expect(stdout).toContain(`${first.requests.length} skipped`);
  });

  it("only requests the missing file after one is deleted", async () => {
    await run(args(), deps(createMockProvider(silentScript)));
    const full = join(outDir, `${bundle.bundleId}.${questionHash(Q1)}.full.json`);
    rmSync(full);
    const mock = createMockProvider(silentScript);
    expect(await run(args(), deps(mock))).toBe(0);
    expect(mock.requests).toHaveLength(1);
    expect(existsSync(full)).toBe(true);
  });

  it("leaves no partial file under a final name when a write is interrupted", async () => {
    const interrupted: PrecomputeFs = {
      ...realFs,
      writeFile: async (p, d) => {
        // Write half the data, then fail, as a killed process would.
        await nodeFs.writeFile(p, d.slice(0, Math.floor(d.length / 2)));
        throw new Error("disk interrupted");
      },
    };
    const mock = createMockProvider(silentScript);
    const code = await run(args(), deps(mock, { fs: interrupted }));
    expect(code).toBe(1);
    const names = readdirSync(outDir);
    expect(names.filter((n) => n.endsWith(".json"))).toEqual([]);
    expect(names.filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });

  it("leaves no final-named file when rename fails", async () => {
    const failing: PrecomputeFs = {
      ...realFs,
      rename: async (a) => {
        if (!a.endsWith("index.json.tmp")) throw new Error("rename interrupted");
        await nodeFs.rename(a, a.replace(/\.tmp$/, ""));
      },
    };
    const code = await run(args(), deps(createMockProvider(silentScript), { fs: failing }));
    expect(code).toBe(1);
    expect(readdirSync(outDir).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    expect(readdirSync(outDir).filter((n) => n !== "index.json")).toEqual([]);
  });
});

describe("precompute index.json", () => {
  it("is byte-identical on a second run", async () => {
    await run(args(), deps(createMockProvider(silentScript)));
    const first = readFileSync(join(outDir, "index.json"));
    await run(args(), deps(createMockProvider([])));
    expect(readFileSync(join(outDir, "index.json")).equals(first)).toBe(true);
  });

  it("lists entries sorted by file name in code-unit order, with no timestamps", async () => {
    writeManifest([Q1, Q2]);
    await run(args(), deps(createMockProvider(silentScript)));
    const index = JSON.parse(readFileSync(join(outDir, "index.json"), "utf8")) as { file: string }[];
    const names = index.map((e) => e.file);
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(names).toHaveLength(2 * (citedIds(bundle).length + 1));
    expect(names).toEqual(files().filter((f) => f !== "index.json"));
    expect(JSON.stringify(index)).not.toMatch(/timestamp|\d{4}-\d{2}-\d{2}T/);
  });
});

describe("precompute minimum interval", () => {
  it("sleeps the remaining interval between requests using the injected clock", async () => {
    let now = 1_000_000;
    const sleeps: number[] = [];
    const mock = createMockProvider(silentScript);
    const code = await run(
      args().map((a) => (a === "0" ? "5000" : a)),
      deps(mock, {
        clock: () => new Date(now),
        sleep: async (ms) => {
          sleeps.push(ms);
          now += ms;
        },
      }),
    );
    expect(code).toBe(0);
    expect(mock.requests.length).toBeGreaterThan(1);
    expect(sleeps).toEqual(Array(mock.requests.length - 1).fill(5000));
  });

  it("does not sleep when enough time has already passed", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const mock = createMockProvider(silentScript);
    await run(
      args().map((a) => (a === "0" ? "1000" : a)),
      deps(mock, {
        clock: () => new Date((now += 2000)),
        sleep: async (ms) => void sleeps.push(ms),
      }),
    );
    expect(sleeps).toEqual([]);
  });
});

describe("precompute silent answers", () => {
  it("writes silent answers and counts them", async () => {
    // First request gets a non-silent answer built from the classifier's own findings; the rest are silent.
    const findings = classify(bundle);
    const good = JSON.stringify({ question: Q1, verdict: findings.verdict, claims: findings.claims.map((c, i) => ({ ...c, id: `a${i + 1}`, text: `Model view: ${c.text}` })), cannotEstablish: [], silent: false });
    const mock = createMockProvider((_r, i) => (i === 0 ? okStep(good) : okStep(silentBody(Q1))));
    const code = await run(args(), deps(mock));
    expect(code).toBe(0);
    const total = citedIds(bundle).length + 1;
    expect(stdout).toContain(`${total} written, 0 skipped, ${total - 1} silent`);
    const idx = JSON.parse(readFileSync(join(outDir, "index.json"), "utf8")) as { silent: boolean }[];
    expect(idx.filter((e) => e.silent)).toHaveLength(total - 1);
  });

  it("writes a silent answer when the model output never validates", async () => {
    const mock = createMockProvider(() => okStep("not json"));
    expect(await run(args(), deps(mock))).toBe(0);
    const rec = JSON.parse(readFileSync(join(outDir, `${bundle.bundleId}.${questionHash(Q1)}.full.json`), "utf8"));
    expect(rec.answer.silent).toBe(true);
    expect(rec.answer.verdict).toBe("SILENT");
    expect(stdout).toMatch(/\d+ silent/);
  });
});

describe("precompute unreadable existing file", () => {
  it("exits non-zero, leaves the file unchanged and processes the rest", async () => {
    const bad = join(outDir, `${bundle.bundleId}.${questionHash(Q1)}.full.json`);
    await nodeFs.mkdir(outDir, { recursive: true });
    writeFileSync(bad, "{ not valid json");
    const mock = createMockProvider(silentScript);
    const code = await run(args(), deps(mock));
    expect(code).toBe(1);
    expect(readFileSync(bad, "utf8")).toBe("{ not valid json");
    expect(mock.requests).toHaveLength(citedIds(bundle).length);
    expect(stderr).toContain(".full.json");
    const idx = JSON.parse(readFileSync(join(outDir, "index.json"), "utf8")) as { file: string }[];
    expect(idx.map((e) => e.file)).not.toContain(`${bundle.bundleId}.${questionHash(Q1)}.full.json`);
    expect(idx).toHaveLength(citedIds(bundle).length);
  });
});

describe("precompute provider error", () => {
  it("stops the run, writes the index and exits non-zero", async () => {
    const mock = createMockProvider([okStep(silentBody(Q1)), { status: 401, body: { error: { message: "bad key" } } }]);
    const code = await run(args(), deps(mock));
    expect(code).toBe(1);
    expect(mock.requests).toHaveLength(2);
    expect(stderr).toContain("Precompute stopped");
    const idx = JSON.parse(readFileSync(join(outDir, "index.json"), "utf8")) as { file: string }[];
    expect(idx).toHaveLength(1);
    expect(files()).toHaveLength(2);
    expect(stdout).toContain("1 written");
  });
});

describe("precompute pre-flight failures", () => {
  const expectNoRequest = async (code: Promise<number>, mock: MockProvider): Promise<void> => {
    expect(await code).toBe(1);
    expect(mock.requests).toHaveLength(0);
    expect(existsSync(outDir)).toBe(false);
  };

  it("rejects a missing manifest", async () => {
    rmSync(manifestPath);
    const mock = createMockProvider([]);
    await expectNoRequest(run(args(), deps(mock)), mock);
    expect(stderr).toContain("Cannot read manifest");
  });

  it("rejects an invalid manifest", async () => {
    writeFileSync(manifestPath, JSON.stringify({ bundles: [] }));
    const mock = createMockProvider([]);
    await expectNoRequest(run(args(), deps(mock)), mock);
    expect(stderr).toContain("Invalid manifest");
  });

  it("rejects an unreadable bundle", async () => {
    rmSync(join(dir, "bundle.json"));
    const mock = createMockProvider([]);
    await expectNoRequest(run(args(), deps(mock)), mock);
    expect(stderr).toContain("Cannot read bundle");
  });

  it("rejects a bundle that fails parseBundle", async () => {
    writeFileSync(join(dir, "bundle.json"), JSON.stringify({ nope: true }));
    const mock = createMockProvider([]);
    await expectNoRequest(run(args(), deps(mock)), mock);
    expect(stderr).toContain("Invalid bundle");
  });

  it("rejects a bundleId unsafe for file names", async () => {
    writeFileSync(join(dir, "bundle.json"), JSON.stringify({ ...bundle, bundleId: "../evil" }));
    const mock = createMockProvider([]);
    expect(await run(args(), deps(mock))).toBe(1);
    expect(mock.requests).toHaveLength(0);
    expect(existsSync(outDir)).toBe(false);
  });

  it("returns 2 for missing or unknown options without a request", async () => {
    const mock = createMockProvider([]);
    expect(await run(["--manifest", manifestPath], deps(mock))).toBe(2);
    expect(await run([...args(), "--bogus"], deps(mock))).toBe(2);
    expect(mock.requests).toHaveLength(0);
  });
});
