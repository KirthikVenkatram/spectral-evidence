import { describe, expect, it } from "vitest";
import { bundleByPod, publicAnswer, publicAnswerIndex } from "../testing/fixtures";
import { burn, initChallenge } from "./challenge";
import { classifySafely } from "./liveVerdict";
import { burnedVerdictLevel, formatTeaserLine, teaserLines } from "./teaserLines";
import { verdictClaim } from "./verdictClaim";

const GRIMSTONE = "dd7bede6-0750-4f8e-a084-adda0482ef0c";
const bundle = bundleByPod("payments-worker-744897fb67-rqszf");
const levelAfterBurn = (id: string) => burnedVerdictLevel(bundle, id);

describe("teaserLines", () => {
  const index = publicAnswerIndex();

  it("reports changed-verdict burns plus the extra id from real data", () => {
    const full = index.find((e) => e.bundleId === GRIMSTONE && e.removedEvidenceId === null)!;
    const lines = teaserLines(index, GRIMSTONE, publicAnswer, "E007", levelAfterBurn);
    expect(lines.some((l) => l.evidenceId === "E007")).toBe(true);
    for (const l of lines) {
      const entry = index.find((e) => e.bundleId === GRIMSTONE && e.removedEvidenceId === l.evidenceId)!;
      expect(l.verdict).toBe(entry.verdict);
      expect(l.verdict !== full.verdict || l.evidenceId === "E007").toBe(true);
    }
  });

  it("takes the level from the classifier verdict of the burned bundle, like the verdict tile", () => {
    const lines = teaserLines(index, GRIMSTONE, publicAnswer, "E007", levelAfterBurn);
    const e001 = lines.find((l) => l.evidenceId === "E001")!;
    expect(formatTeaserLine(e001)).toBe("Burn E001 → ROLLOUT · probable");
    for (const l of lines) {
      const findings = classifySafely(burn(initChallenge(bundle), l.evidenceId).workingBundle);
      expect(l.level).toBe(verdictClaim(findings.verdict, findings.claims)?.level ?? null);
    }
  });

  it("ignores the level of the answer's own claims", () => {
    const lines = teaserLines(index, GRIMSTONE, publicAnswer, "E007", () => "hypothesis");
    expect(lines.every((l) => l.level === "hypothesis")).toBe(true);
  });

  it("skips entries whose answer file is missing and never throws", () => {
    expect(teaserLines(index, GRIMSTONE, () => undefined, "E007", levelAfterBurn)).toEqual([]);
    expect(
      teaserLines(index, GRIMSTONE, () => { throw new Error("boom"); }, "E007", levelAfterBurn),
    ).toEqual([]);
  });

  it("formats the fixed template", () => {
    expect(formatTeaserLine({ evidenceId: "E001", verdict: "UNKNOWN", level: "probable" })).toBe(
      "Burn E001 → UNKNOWN · probable",
    );
    expect(formatTeaserLine({ evidenceId: "E001", verdict: "UNKNOWN", level: null })).toBe("Burn E001 → UNKNOWN");
  });
});
