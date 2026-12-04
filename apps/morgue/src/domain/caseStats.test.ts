// @vitest-environment node
import { describe, expect, it } from "vitest";
import { bundleByPod, capturedBundles } from "../testing/fixtures.js";
import { caseStats, evidenceShare, isGrimstone, pickGrimstone, verdictTone } from "./caseStats.js";

describe("caseStats", () => {
  it("counts present, missing and redacted from the bundle", () => {
    const b = bundleByPod("payments-worker-744897fb67-rqszf");
    expect(caseStats(b)).toEqual({ present: 12, missing: 2, redacted: 0 });
  });

  it("computes the share of expected evidence that was captured", () => {
    expect(evidenceShare({ present: 12, missing: 2 })).toBe(86);
    expect(evidenceShare({ present: 0, missing: 0 })).toBe(0);
    expect(evidenceShare({ present: 3, missing: 0 })).toBe(100);
  });

  it("picks the container_terminated Grimstone bundle (payments-worker OOM), not the pod_deleted one", () => {
    const sorted = capturedBundles();
    const pick = pickGrimstone(sorted);
    expect(pick && isGrimstone(pick)).toBe(true);
    expect(pick?.trigger).toBe("container_terminated");
    expect(pick?.bundleId.startsWith("dd7bede6")).toBe(true);
    // Order does not matter: the pod_deleted bundle first still yields the same pick.
    const deletedFirst = [...sorted].sort((a, b) => (a.trigger === "pod_deleted" ? -1 : b.trigger === "pod_deleted" ? 1 : 0));
    expect(pickGrimstone(deletedFirst)).toBe(pick);
  });

  it("falls back to the first Grimstone bundle when none has a container_terminated trigger", () => {
    const grim = capturedBundles().filter((b) => isGrimstone(b) && b.trigger !== "container_terminated");
    expect(grim.length).toBeGreaterThan(0);
    expect(pickGrimstone(grim)).toBe(grim[0]);
  });

  it("falls back to the first bundle when none is Grimstone", () => {
    const others = capturedBundles().filter((b) => !isGrimstone(b));
    expect(others.length).toBeGreaterThan(0);
    expect(pickGrimstone(others)).toBe(others[0]);
  });

  it("returns null for an empty list", () => {
    expect(pickGrimstone([])).toBeNull();
  });

  it.each([
    ["OOM", "rose"],
    ["PROBE", "amber"],
    ["IMAGE", "blue"],
    ["ROLLOUT", "violet"],
    ["DELETED", "grey"],
    ["UNKNOWN", "grey"],
    ["SILENT", "grey"],
  ] as const)("maps %s to %s", (verdict, tone) => {
    expect(verdictTone(verdict)).toBe(tone);
  });
});
