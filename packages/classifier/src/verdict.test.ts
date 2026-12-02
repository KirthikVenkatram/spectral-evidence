import { describe, expect, it } from "vitest";
import type { ClaimLevel } from "@spectral/schema";
import type { Verdict } from "./findings.js";
import type { VerdictCandidate } from "./rules/types.js";
import { deriveVerdict } from "./verdict.js";

function r(category: Verdict, level: ClaimLevel): VerdictCandidate {
  return { category, level };
}

describe("deriveVerdict", () => {
  it("returns UNKNOWN with no candidates", () => {
    expect(deriveVerdict([])).toBe("UNKNOWN");
  });

  it("returns UNKNOWN when the best level is hypothesis", () => {
    expect(deriveVerdict([r("OOM", "hypothesis"), r("PROBE", "hypothesis")])).toBe("UNKNOWN");
  });

  it("follows the tie-break priority OOM > IMAGE > PROBE > DELETED > ROLLOUT", () => {
    const order: Verdict[] = ["OOM", "IMAGE", "PROBE", "DELETED", "ROLLOUT"];
    for (let i = 0; i < order.length; i++) {
      const remaining = order.slice(i);
      for (const level of ["probable", "confirmed"] as const) {
        const candidates = [...remaining].reverse().map((c) => r(c, level));
        expect(deriveVerdict(candidates)).toBe(order[i]);
      }
    }
  });

  it("lets a higher level beat a higher-priority category", () => {
    expect(deriveVerdict([r("OOM", "probable"), r("ROLLOUT", "confirmed")])).toBe("ROLLOUT");
    expect(deriveVerdict([r("OOM", "hypothesis"), r("ROLLOUT", "probable")])).toBe("ROLLOUT");
    expect(deriveVerdict([r("IMAGE", "probable"), r("PROBE", "confirmed")])).toBe("PROBE");
  });

  it("treats a confirmed DELETED candidate as a normal candidate", () => {
    expect(deriveVerdict([r("DELETED", "confirmed")])).toBe("DELETED");
    expect(deriveVerdict([r("ROLLOUT", "probable"), r("DELETED", "confirmed")])).toBe("DELETED");
    expect(deriveVerdict([r("PROBE", "confirmed"), r("DELETED", "confirmed")])).toBe("PROBE");
    expect(deriveVerdict([r("OOM", "confirmed"), r("DELETED", "confirmed")])).toBe("OOM");
  });

  it("does not depend on candidate order", () => {
    const a = [r("PROBE", "probable"), r("IMAGE", "probable")];
    expect(deriveVerdict(a)).toBe("IMAGE");
    expect(deriveVerdict([...a].reverse())).toBe("IMAGE");
  });
});
