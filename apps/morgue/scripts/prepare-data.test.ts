import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkDataSet } from "./prepare-data.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "../../../fixtures/captured");
const publicDataDir = join(here, "../public/data");

type Json = Record<string, any>;

const readJson = (path: string): Json => JSON.parse(readFileSync(path, "utf8")) as Json;

const bundleFiles = readdirSync(fixturesDir).filter((f) => f.endsWith(".json")).sort();
const rawBundles = new Map<string, Json>(bundleFiles.map((f) => [f, readJson(join(fixturesDir, f))]));
const rawIndex = readJson(join(publicDataDir, "index.json")) as unknown as Json[];
const rawAnswers = new Map<string, Json>(
  rawIndex.map((entry) => [entry.file as string, readJson(join(publicDataDir, entry.file as string))]),
);

type DataSet = { bundles: Map<string, Json>; index: Json[]; answers: Map<string, Json> };

function cloneSeed(): DataSet {
  return {
    bundles: structuredClone(rawBundles),
    index: structuredClone(rawIndex),
    answers: structuredClone(rawAnswers),
  };
}

const run = (d: DataSet) => checkDataSet(d.bundles, d.index, d.answers);

/** Bundles that at least one index entry refers to, with their file names. */
const bundleFileById = new Map<string, string>();
for (const [file, b] of rawBundles) bundleFileById.set(b.bundleId as string, file);

/** Index positions whose answer has at least one citation (needed for the quote mutation). */
const citedEntries = rawIndex
  .map((entry, i) => ({ entry, i }))
  .filter(({ entry }) =>
    (rawAnswers.get(entry.file as string)?.answer.claims as Json[]).some((c) => (c.citations as Json[]).length > 0),
  );

describe("checkDataSet seed data", () => {
  it("accepts the real fixtures and public data unchanged", () => {
    expect(run(cloneSeed())).toEqual([]);
  });
});

describe("checkDataSet property tests", () => {
  // Feature: morgue-ui, Property 16: Prepare-data validation reports every corrupted field and never echoes evidence content
  // **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.10**
  it("reports a corrupted field by file name and never echoes evidence content", () => {
    const mutation = fc.oneof(
      fc.record({ kind: fc.constant("badHash" as const), bundle: fc.nat(), entry: fc.nat(), digit: fc.nat(15) }),
      fc.record({ kind: fc.constant("badBundleId" as const), index: fc.nat(), id: fc.uuid() }),
      fc.record({ kind: fc.constant("dangling" as const), index: fc.nat() }),
      fc.record({
        kind: fc.constant("badQuote" as const),
        pick: fc.nat(),
        claim: fc.nat(),
        citation: fc.nat(),
        suffix: fc.string({ maxLength: 12 }),
      }),
      fc.record({
        kind: fc.constant("sentinel" as const),
        bundle: fc.nat(),
        item: fc.nat(),
        token: fc.stringMatching(/^[a-z0-9]{12,24}$/),
      }),
    );

    fc.assert(
      fc.property(mutation, (m) => {
        const d = cloneSeed();
        let affectedFile: string;
        let sentinel: string | null = null;

        switch (m.kind) {
          case "badHash": {
            const file = bundleFiles[m.bundle % bundleFiles.length]!;
            const entries = d.bundles.get(file)!.manifest.entries as Json[];
            const e = entries[m.entry % entries.length]!;
            const first = (e.sha256 as string)[0]!;
            const swap = m.digit.toString(16);
            e.sha256 = (swap === first ? ((m.digit + 1) % 16).toString(16) : swap) + (e.sha256 as string).slice(1);
            affectedFile = file;
            break;
          }
          case "badBundleId": {
            const entry = d.index[m.index % d.index.length]!;
            const answer = d.answers.get(entry.file as string)!;
            fc.pre(m.id !== answer.bundleId);
            answer.bundleId = m.id;
            affectedFile = entry.file as string;
            break;
          }
          case "dangling": {
            const entry = d.index[m.index % d.index.length]!;
            d.answers.delete(entry.file as string);
            affectedFile = entry.file as string;
            break;
          }
          case "badQuote": {
            const { entry } = citedEntries[m.pick % citedEntries.length]!;
            const answer = d.answers.get(entry.file as string)!;
            const claims = (answer.answer.claims as Json[]).filter((c) => (c.citations as Json[]).length > 0);
            const claim = claims[m.claim % claims.length]!;
            const citation = (claim.citations as Json[])[m.citation % (claim.citations as Json[]).length]!;
            const quote = `\u0001absent-quote-${m.suffix}`;
            const content = [...rawBundles.values()].flatMap((b) => b.evidence as Json[]).map((e) => e.content as string);
            fc.pre(!content.some((c) => c.includes(quote)));
            citation.quote = quote;
            affectedFile = entry.file as string;
            break;
          }
          case "sentinel": {
            const file = bundleFiles[m.bundle % bundleFiles.length]!;
            const evidence = d.bundles.get(file)!.evidence as Json[];
            sentinel = `SENTINEL_${m.token}`;
            // Content changes while the manifest hash stays, so the bundle is corrupted.
            evidence[m.item % evidence.length]!.content = sentinel;
            affectedFile = file;
            break;
          }
        }

        const issues = run(d);
        expect(issues.length).toBeGreaterThanOrEqual(1);
        expect(issues.some((i) => i.file === affectedFile)).toBe(true);
        if (sentinel !== null) {
          for (const i of issues) {
            expect(i.message).not.toContain(sentinel);
            expect(i.file).not.toContain(sentinel);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});
