// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { bundleByPod, capturedBundles } from "../testing/fixtures.js";
import { incidentTime } from "./incidentTime.js";

function withContent(bundle: EvidenceBundle, kind: string, content: string): EvidenceBundle {
  return { ...bundle, evidence: bundle.evidence.map((e) => (e.kind === kind ? { ...e, content } : e)) };
}

describe("incidentTime", () => {
  it("reads the termination time from the container status", () => {
    const t = incidentTime(bundleByPod("payments-worker-744897fb67-rqszf"));
    expect(t).toEqual({ kind: "died", iso: "2026-12-02T09:44:07Z", evidenceId: "E001" });
  });

  it("takes the latest terminated time of state and lastState", () => {
    const t = incidentTime(bundleByPod("oom-ghost"));
    expect(t).toMatchObject({ kind: "died", iso: "2026-12-02T09:43:46Z" });
  });

  it("falls back to collectedAt as 'captured' when no container status holds a time", () => {
    const deleted = bundleByPod("payments-worker-744897fb67-p29tq");
    expect(incidentTime(deleted)).toEqual({ kind: "captured", iso: deleted.collectedAt });
  });

  it("falls back when the status is not JSON", () => {
    const b = withContent(bundleByPod("oom-ghost"), "container_status", "not json at all");
    expect(incidentTime(b)).toEqual({ kind: "captured", iso: b.collectedAt });
  });

  it("falls back when the finishedAt value is not a time", () => {
    const b = withContent(
      bundleByPod("oom-ghost"),
      "container_status",
      JSON.stringify({ state: { terminated: { finishedAt: "yesterday" } } }),
    );
    expect(incidentTime(b).kind).toBe("captured");
  });

  it("never throws for any captured bundle", () => {
    for (const b of capturedBundles()) expect(() => incidentTime(b)).not.toThrow();
  });
});

describe("incidentTime for a deleted pod", () => {
  it("uses the latest Killing event time when no container status has one", () => {
    const base = bundleByPod("payments-worker-744897fb67-p29tq");
    const killing = JSON.stringify({ reason: "Killing", lastTimestamp: "2026-12-02T09:50:00Z" });
    const item = { ...base.evidence[0]!, id: "E099", kind: "event" as const, content: killing };
    const b: EvidenceBundle = { ...base, evidence: [...base.evidence, item] };
    expect(incidentTime(b)).toEqual({ kind: "died", iso: "2026-12-02T09:50:00Z", evidenceId: "E099" });
  });
});
