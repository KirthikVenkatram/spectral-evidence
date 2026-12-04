// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { bundleByPod, capturedBundles } from "../testing/fixtures.js";
import { timelineEvents } from "./timeline.js";

describe("timelineEvents", () => {
  it("derives rollout, termination and restart events for the Grimstone worker, in time order", () => {
    const events = timelineEvents(bundleByPod("payments-worker-744897fb67-rqszf"));
    expect(events.map((e) => [e.kind, e.evidenceId, e.at])).toEqual([
      ["rollout", "E009", "2026-12-02T09:42:58Z"],
      ["termination", "E001", "2026-12-02T09:44:07Z"],
      ["restart", "E007", "2026-12-02T09:44:09Z"],
    ]);
    expect(events[0]).toMatchObject({ text: "Rollout: release v2.4.0", quote: "release v2.4.0" });
    expect(events[1]).toMatchObject({ text: "OOMKilled, exit 137", quote: "OOMKilled" });
  });

  it("derives a killing event as a deletion", () => {
    const events = timelineEvents(bundleByPod("probe-ghost"));
    expect(events.some((e) => e.kind === "deletion" && e.evidenceId === "E009" && e.quote === "Killing")).toBe(true);
  });

  it("does not invent a deletion for a deleted pod with no killing event", () => {
    const events = timelineEvents(bundleByPod("payments-worker-744897fb67-p29tq"));
    expect(events.some((e) => e.kind === "deletion")).toBe(false);
    expect(events.map((e) => e.kind)).toEqual(["rollout", "restart"]);
  });

  it("returns an empty list when there is nothing to derive", () => {
    const empty: EvidenceBundle = { ...bundleByPod("oom-ghost"), evidence: [] };
    expect(timelineEvents(empty)).toEqual([]);
  });

  it("skips content that is not JSON", () => {
    const b = bundleByPod("oom-ghost");
    const broken: EvidenceBundle = { ...b, evidence: b.evidence.map((e) => ({ ...e, content: "<<not json>>" })) };
    expect(timelineEvents(broken)).toEqual([]);
  });

  it("cites exactly one existing item per event, with the quote in its content", () => {
    for (const b of capturedBundles()) {
      for (const e of timelineEvents(b)) {
        const item = b.evidence.find((x) => x.id === e.evidenceId);
        expect(item, `${b.pod.name} ${e.evidenceId}`).toBeDefined();
        expect(item?.content.includes(e.quote)).toBe(true);
      }
    }
  });

  describe("per-rule edge cases on synthetic items", () => {
    const base = bundleByPod("oom-ghost");
    const template = base.evidence[0]!;
    const make = (id: string, kind: "rollout" | "event" | "container_status", content: string) => ({ ...template, id, kind, content });
    const bundleOf = (...items: ReturnType<typeof make>[]): EvidenceBundle => ({ ...base, evidence: items });

    it("quotes the creation time when a rollout has no change cause", () => {
      const content = JSON.stringify({ replicaSets: [{ creationTimestamp: "2026-12-02T09:00:00Z" }] });
      const [e] = timelineEvents(bundleOf(make("E900", "rollout", content)));
      expect(e).toMatchObject({ kind: "rollout", text: "Rollout", quote: "2026-12-02T09:00:00Z" });
    });

    it("uses the newest replica set of a rollout", () => {
      const content = JSON.stringify({
        replicaSets: [
          { creationTimestamp: "2026-12-02T08:00:00Z", changeCause: "old release" },
          { creationTimestamp: "2026-12-02T09:00:00Z", changeCause: "new release" },
        ],
      });
      expect(timelineEvents(bundleOf(make("E900", "rollout", content)))[0]?.quote).toBe("new release");
    });

    it("ignores events whose reason is not BackOff or Killing", () => {
      const content = JSON.stringify({ reason: "Scheduled", lastTimestamp: "2026-12-02T09:00:00Z" });
      expect(timelineEvents(bundleOf(make("E900", "event", content)))).toEqual([]);
    });

    it("skips an event with no valid time", () => {
      const content = JSON.stringify({ reason: "BackOff", lastTimestamp: "soon" });
      expect(timelineEvents(bundleOf(make("E900", "event", content)))).toEqual([]);
    });

    it("skips a termination whose reason is missing from the content", () => {
      const content = JSON.stringify({ state: { terminated: { finishedAt: "2026-12-02T09:00:00Z" } } });
      expect(timelineEvents(bundleOf(make("E900", "container_status", content)))).toEqual([]);
    });

    it("orders events with the same time by evidence ID", () => {
      const content = JSON.stringify({ reason: "BackOff", lastTimestamp: "2026-12-02T09:00:00Z" });
      const events = timelineEvents(bundleOf(make("E902", "event", content), make("E901", "event", content)));
      expect(events.map((e) => e.evidenceId)).toEqual(["E901", "E902"]);
    });
  });
});
