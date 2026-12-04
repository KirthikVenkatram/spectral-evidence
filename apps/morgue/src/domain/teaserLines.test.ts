import { describe, expect, it } from "vitest";
import { publicAnswer, publicAnswerIndex } from "../testing/fixtures";
import { formatTeaserLine, teaserLines } from "./teaserLines";

const GRIMSTONE = "dd7bede6-0750-4f8e-a084-adda0482ef0c";

describe("teaserLines", () => {
  const index = publicAnswerIndex();

  it("reports changed-verdict burns plus the extra id from real data", () => {
    const full = index.find((e) => e.bundleId === GRIMSTONE && e.removedEvidenceId === null)!;
    const lines = teaserLines(index, GRIMSTONE, publicAnswer, "E007");
    expect(lines.some((l) => l.evidenceId === "E007")).toBe(true);
    for (const l of lines) {
      const entry = index.find((e) => e.bundleId === GRIMSTONE && e.removedEvidenceId === l.evidenceId)!;
      expect(l.verdict).toBe(entry.verdict);
      expect(l.verdict !== full.verdict || l.evidenceId === "E007").toBe(true);
    }
  });

  it("takes the level from the answer's headline claim (ids a1, a2) in real data", () => {
    const lines = teaserLines(index, GRIMSTONE, publicAnswer, "E007");
    const e001 = lines.find((l) => l.evidenceId === "E001")!;
    expect(e001.level).not.toBeNull();
    expect(formatTeaserLine(e001)).toMatch(/^Burn E001 → ROLLOUT · (confirmed|probable|hypothesis)$/);
  });

  it("skips entries whose answer file is missing and never throws", () => {
    expect(teaserLines(index, GRIMSTONE, () => undefined, "E007")).toEqual([]);
    expect(teaserLines(index, GRIMSTONE, () => { throw new Error("boom"); }, "E007")).toEqual([]);
  });

  it("formats the fixed template", () => {
    expect(formatTeaserLine({ evidenceId: "E001", verdict: "UNKNOWN", level: "probable" })).toBe(
      "Burn E001 → UNKNOWN · probable",
    );
    expect(formatTeaserLine({ evidenceId: "E001", verdict: "UNKNOWN", level: null })).toBe("Burn E001 → UNKNOWN");
  });
});
