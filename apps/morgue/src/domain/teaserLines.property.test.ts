// @vitest-environment node
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { AnswerIndex, ClaimLevel, PrecomputedAnswer } from "@spectral/schema";
import { formatTeaserLine, teaserLines, type TeaserLine } from "./teaserLines";

const RUNS = { numRuns: 100 };
const BUNDLE = "bundle-under-test";
const VERDICT_RULE: Record<string, string> = {
  OOM: "oom",
  PROBE: "probe",
  IMAGE: "image",
  ROLLOUT: "rollout",
  DELETED: "deleted",
};
const VERDICTS = [...Object.keys(VERDICT_RULE), "UNKNOWN"];
const LEVELS: ClaimLevel[] = ["confirmed", "probable", "hypothesis"];

const idArb = fc.integer({ min: 1, max: 20 }).map((n) => `E${String(n).padStart(3, "0")}`);
const verdictArb = fc.constantFrom(...VERDICTS);

interface Scenario {
  index: AnswerIndex;
  fileLevels: Map<string, ClaimLevel | null>;
  present: Set<string>;
  fullVerdict: string;
  extraId: string;
  burns: { id: string; verdict: string }[];
}

const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    fullVerdict: verdictArb,
    ids: fc.uniqueArray(idArb, { minLength: 0, maxLength: 8 }),
    extraId: idArb,
    other: fc.array(fc.tuple(idArb, verdictArb), { maxLength: 4 }),
  })
  .chain(({ fullVerdict, ids, extraId, other }) =>
    fc
      .record({
        verdicts: fc.array(verdictArb, { minLength: ids.length, maxLength: ids.length }),
        levels: fc.array(fc.option(fc.constantFrom(...LEVELS), { nil: null }), { minLength: ids.length + 1, maxLength: ids.length + 1 }),
        present: fc.array(fc.boolean(), { minLength: ids.length + 1, maxLength: ids.length + 1 }),
      })
      .map(({ verdicts, levels, present }) => {
        const burns = ids.map((id, i) => ({ id, verdict: verdicts[i] as string }));
        const entry = (file: string, bundleId: string, removed: string | null, verdict: string) => ({
          file,
          bundleId,
          question: "q",
          removedEvidenceId: removed,
          verdict,
          silent: false,
        });
        const index: AnswerIndex = [
          entry("full.json", BUNDLE, null, fullVerdict),
          ...burns.map((b) => entry(`${b.id}.json`, BUNDLE, b.id, b.verdict)),
          ...other.map(([id, v], i) => entry(`other-${i}.json`, "another-bundle", id, v)),
        ];
        const fileLevels = new Map<string, ClaimLevel | null>();
        const presentFiles = new Set<string>();
        burns.forEach((b, i) => {
          fileLevels.set(`${b.id}.json`, levels[i] ?? null);
          if (present[i]) presentFiles.add(`${b.id}.json`);
        });
        return { index, fileLevels, present: presentFiles, fullVerdict, extraId, burns };
      }),
  );

function answerFor(s: Scenario) {
  return (file: string): PrecomputedAnswer | undefined => {
    if (!s.present.has(file)) return undefined;
    const burn = s.burns.find((b) => `${b.id}.json` === file);
    const level = s.fileLevels.get(file) ?? null;
    const rule = burn ? VERDICT_RULE[burn.verdict] : undefined;
    const claims = level !== null && rule !== undefined ? [{ id: "a1", level, citations: [] }] : [];
    return { answer: { claims } } as unknown as PrecomputedAnswer;
  };
}

describe("teaserLines properties", () => {
  // Feature: morgue-ui-seance-restyle, Property 1: Teaser lines only report variants that changed verdict, or the required extra evidence id
  // **Validates: Requirements 4.6, 4.3**
  it("reports exactly the present single-burn variants that changed verdict, plus the extra id", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const lines = teaserLines(s.index, BUNDLE, answerFor(s), s.extraId, () => null);
        const expected = s.burns
          .filter((b) => s.present.has(`${b.id}.json`) && (b.verdict !== s.fullVerdict || b.id === s.extraId))
          .map((b) => b.id);
        expect(lines.map((l) => l.evidenceId)).toEqual(expected);
        for (const line of lines) {
          const burn = s.burns.find((b) => b.id === line.evidenceId);
          expect(burn).toBeDefined();
          expect(line.verdict).toBe(burn?.verdict);
          expect(line.verdict !== s.fullVerdict || line.evidenceId === s.extraId).toBe(true);
        }
      }),
      RUNS,
    );
  });

  // Feature: morgue-ui-seance-restyle, Property 2: Teaser line text follows the fixed template
  // **Validates: Requirements 4.6, 4.3**
  it("formats every line as 'Burn <id> → <VERDICT> · <level>' (level omitted when no claim cites)", () => {
    const lineArb: fc.Arbitrary<TeaserLine> = fc.record({
      evidenceId: idArb,
      verdict: verdictArb,
      level: fc.option(fc.constantFrom(...LEVELS), { nil: null }),
    });
    fc.assert(
      fc.property(lineArb, (line) => {
        const text = formatTeaserLine(line);
        const expected =
          line.level === null
            ? `Burn ${line.evidenceId} → ${line.verdict}`
            : `Burn ${line.evidenceId} → ${line.verdict} · ${line.level}`;
        expect(text).toBe(expected);
      }),
      RUNS,
    );
    fc.assert(
      fc.property(scenarioArb, (s) => {
        for (const line of teaserLines(s.index, BUNDLE, answerFor(s), s.extraId, () => null)) {
          expect(formatTeaserLine(line)).toMatch(/^Burn E\d{3} → [A-Z]+( · (confirmed|probable|hypothesis))?$/);
        }
      }),
      RUNS,
    );
  });
});
