// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { bundleByPod, capturedBundles } from "../testing/fixtures.js";
import { previewSample } from "./previewSample.js";

describe("previewSample", () => {
  it("reports the verdict, the first claim and up to two burn results", () => {
    const sample = previewSample(bundleByPod("payments-worker-744897fb67-rqszf"));
    expect(sample).not.toBeNull();
    expect(sample?.verdict).toBeTruthy();
    expect(sample?.claimText).toBeTruthy();
    expect(sample?.burns.length).toBeGreaterThan(0);
    expect(sample?.burns.length).toBeLessThanOrEqual(2);
    for (const b of sample?.burns ?? []) {
      expect(["verdict-changed", "certainty-drops", "claim-gone", "no-change"]).toContain(b.outcome);
      expect(b.text.length).toBeGreaterThan(0);
    }
  });

  it("computes a result for every captured bundle without throwing", () => {
    for (const b of capturedBundles()) expect(() => previewSample(b)).not.toThrow();
  });

  it("returns null when the classifier has no claim to challenge", () => {
    const b = bundleByPod("oom-ghost");
    const stripped: EvidenceBundle = { ...b, evidence: [] };
    expect(previewSample(stripped)).toBeNull();
  });
});
