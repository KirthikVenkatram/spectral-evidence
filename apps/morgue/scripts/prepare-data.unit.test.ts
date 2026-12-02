import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "./prepare-data.js";

type Json = Record<string, any>;

const here = dirname(fileURLToPath(import.meta.url));
const realFixturesDir = join(here, "../../../fixtures/captured");
const realDataDir = join(here, "../public/data");

const readJson = (path: string): Json => JSON.parse(readFileSync(path, "utf8")) as Json;
const writeJson = (path: string, value: unknown): void => writeFileSync(path, JSON.stringify(value), "utf8");

let root: string;
let fixturesDir: string;
let publicDataDir: string;
let bundleFile: string;
let answerFiles: string[];

/** Copies one synthetic bundle and the answers that refer to it into fresh temp dirs. */
function seed(): void {
  root = mkdtempSync(join(tmpdir(), "prepare-data-"));
  fixturesDir = join(root, "fixtures");
  publicDataDir = join(root, "public-data");
  mkdirSync(fixturesDir, { recursive: true });
  mkdirSync(publicDataDir, { recursive: true });

  const realIndex = readJson(join(realDataDir, "index.json")) as unknown as Json[];
  const fixtureNames = readdirSync(realFixturesDir).filter((f) => f.endsWith(".json")).sort();
  const withAnswers = fixtureNames.find((f) => {
    const id = readJson(join(realFixturesDir, f)).bundleId;
    return realIndex.some((e) => e.bundleId === id && e.removedEvidenceId === null);
  })!;
  bundleFile = withAnswers;
  copyFileSync(join(realFixturesDir, bundleFile), join(fixturesDir, bundleFile));

  const bundleId = readJson(join(fixturesDir, bundleFile)).bundleId;
  const entries = realIndex.filter((e) => e.bundleId === bundleId);
  answerFiles = entries.map((e) => e.file as string);
  for (const f of answerFiles) copyFileSync(join(realDataDir, f), join(publicDataDir, f));
  writeJson(join(publicDataDir, "index.json"), entries);
}

const bundlesDir = (): string => join(publicDataDir, "bundles");

beforeEach(() => {
  seed();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.exitCode = undefined;
});

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe("prepare-data run()", () => {
  it("accepts a valid set, exits 0 and writes bundles/index.json", async () => {
    await run({ fixturesDir, publicDataDir });

    expect(process.exitCode).toBeUndefined();
    expect(readJson(join(bundlesDir(), "index.json"))).toEqual([bundleFile]);
    expect(existsSync(join(bundlesDir(), bundleFile))).toBe(true);
  });

  it("rejects a bundle whose manifest hash is wrong", async () => {
    const path = join(fixturesDir, bundleFile);
    const bundle = readJson(path);
    const e = bundle.manifest.entries[0];
    e.sha256 = (e.sha256[0] === "0" ? "1" : "0") + e.sha256.slice(1);
    writeJson(path, bundle);

    await run({ fixturesDir, publicDataDir });

    expect(process.exitCode).toBe(1);
    expect(existsSync(bundlesDir())).toBe(false);
  });

  it("rejects a data set with no index file", async () => {
    rmSync(join(publicDataDir, "index.json"));

    await run({ fixturesDir, publicDataDir });

    expect(process.exitCode).toBe(1);
    expect(existsSync(bundlesDir())).toBe(false);
  });

  it("rejects an index entry whose bundleId has no bundle", async () => {
    rmSync(join(fixturesDir, bundleFile));

    await run({ fixturesDir, publicDataDir });

    expect(process.exitCode).toBe(1);
    expect(existsSync(bundlesDir())).toBe(false);
  });

  it("rejects an index entry that does not match its answer file", async () => {
    const path = join(publicDataDir, "index.json");
    const index = readJson(path) as unknown as Json[];
    index[0]!.question = `${index[0]!.question} (changed)`;
    writeJson(path, index);

    await run({ fixturesDir, publicDataDir });

    expect(process.exitCode).toBe(1);
    expect(existsSync(bundlesDir())).toBe(false);
  });

  it("rejects an answer whose cited quote is not in the evidence", async () => {
    const index = readJson(join(publicDataDir, "index.json")) as unknown as Json[];
    let changed = false;
    for (const entry of index) {
      const path = join(publicDataDir, entry.file as string);
      const answer = readJson(path);
      const claim = (answer.answer.claims as Json[]).find((c) => (c.citations as Json[]).length > 0);
      if (claim === undefined) continue;
      claim.citations[0].quote = "\u0001quote-that-is-not-in-any-evidence";
      writeJson(path, answer);
      changed = true;
      break;
    }
    expect(changed).toBe(true);

    await run({ fixturesDir, publicDataDir });

    expect(process.exitCode).toBe(1);
    expect(existsSync(bundlesDir())).toBe(false);
  });
});
