// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaimLevel } from "@spectral/schema";
import { bundleByPod } from "../testing/fixtures.js";

/**
 * The real classifier cannot be steered to every outcome from a captured fixture, so
 * the classifier is replaced by a script keyed on which evidence the bundle still holds.
 * `burn`, `initChallenge` and `levelIndex` stay real.
 */
type Script = (present: ReadonlySet<string>) => { verdict: string; claims: Array<{ id: string; text: string; level: ClaimLevel; citations: Array<{ evidenceId: string; quote: string }> }> };
let script: Script;

vi.mock("./liveVerdict.js", () => ({
  classifySafely: (bundle: { evidence: Array<{ id: string }> }) => script(new Set(bundle.evidence.map((e) => e.id))),
}));
vi.mock("./liveVerdict", () => ({
  classifySafely: (bundle: { evidence: Array<{ id: string }> }) => script(new Set(bundle.evidence.map((e) => e.id))),
}));

const { previewSample } = await import("./previewSample.js");

const bundle = bundleByPod("oom-ghost");
const [a, b] = bundle.evidence.map((e) => e.id) as [string, string];

function claim(level: ClaimLevel, ids: string[] = [a, b]) {
  return { id: "c1", text: "claim text", level, citations: ids.map((evidenceId) => ({ evidenceId, quote: "q" })) };
}

describe("previewSample outcomes", () => {
  beforeEach(() => {
    script = () => ({ verdict: "OOM", claims: [claim("confirmed")] });
  });

  it("reports verdict-changed with both verdict words", () => {
    script = (present) => ({ verdict: present.has(a) ? "OOM" : "UNKNOWN", claims: [claim("confirmed")] });
    const sample = previewSample(bundle);
    expect(sample?.burns[0]).toEqual({ evidenceId: a, outcome: "verdict-changed", text: "verdict OOM → UNKNOWN" });
    expect(sample?.burns[1]?.outcome).toBe("no-change");
  });

  it("reports certainty-drops when the claim level falls and the verdict holds", () => {
    script = (present) => ({ verdict: "OOM", claims: [claim(present.has(b) ? "confirmed" : "probable")] });
    const sample = previewSample(bundle);
    expect(sample?.burns[1]).toEqual({ evidenceId: b, outcome: "certainty-drops", text: "certainty drops to probable" });
    expect(sample?.burns[0]?.outcome).toBe("no-change");
  });

  it("reports claim-gone when the claim disappears and the verdict holds", () => {
    script = (present) => ({ verdict: "OOM", claims: present.has(a) ? [claim("confirmed")] : [] });
    expect(previewSample(bundle)?.burns[0]).toEqual({ evidenceId: a, outcome: "claim-gone", text: "the spirits can't tell" });
  });

  it("reports no-change when verdict, claim and level are unchanged", () => {
    const sample = previewSample(bundle);
    expect(sample?.burns.map((x) => x.outcome)).toEqual(["no-change", "no-change"]);
    expect(sample).toMatchObject({ verdict: "OOM", claimText: "claim text", level: "confirmed" });
  });

  it("treats a level that rises as no change", () => {
    script = (present) => ({ verdict: "OOM", claims: [claim(present.has(a) ? "probable" : "confirmed")] });
    expect(previewSample(bundle)?.burns[0]?.outcome).toBe("no-change");
  });

  it("burns at most two distinct cited items", () => {
    script = () => ({ verdict: "OOM", claims: [claim("confirmed", [a, a, b, "E777"])] });
    expect(previewSample(bundle)?.burns.map((x) => x.evidenceId)).toEqual([a, b]);
  });

  it("skips a cited item that cannot be burned", () => {
    script = () => ({ verdict: "OOM", claims: [claim("confirmed", ["E777"])] });
    expect(previewSample(bundle)?.burns).toEqual([]);
  });

  it("is not computable when the classifier returns no claims", () => {
    script = () => ({ verdict: "UNKNOWN", claims: [] });
    expect(previewSample(bundle)).toBeNull();
  });
});
