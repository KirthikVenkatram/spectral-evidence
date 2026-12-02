import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseBundle } from "./parse.js";
import {
  containerStatusContentArb,
  forcedBundleArb,
  logContentArb,
  nodeConditionContentArb,
  rolloutScenarioArb,
  validBundleArb,
  withRolloutScenario,
} from "./arbitraries.js";

/** Pod-name prefix ownership: `pod` starts with `name + "-"` and the remainder is non-empty with no dash. */
function namePrefixOwns(pod: string, name: string): boolean {
  if (!pod.startsWith(`${name}-`)) return false;
  const rest = pod.slice(name.length + 1);
  return rest.length > 0 && !rest.includes("-");
}

describe("forced-content arbitraries", () => {
  it("generate valid bundles that include forced kinds", () => {
    const kinds = new Set<string>();
    fc.assert(
      fc.property(forcedBundleArb(), (bundle) => {
        expect(parseBundle(JSON.parse(JSON.stringify(bundle))).success).toBe(true);
        for (const e of bundle.evidence) kinds.add(e.kind);
      }),
      { numRuns: 100 },
    );
    expect(kinds.has("rollout")).toBe(true);
    expect(kinds.has("node_condition")).toBe(true);
  });

  it("produce covering shapes", () => {
    const status = fc.sample(containerStatusContentArb, 200).join("\n");
    expect(status).toContain("OOMKilled");
    expect(status).toContain('"exitCode": 137');
    expect(status).toContain('"waiting"');
    const logs = fc.sample(logContentArb, 200).join("\n");
    expect(logs).toContain("kube-probe");
    const nodes = fc.sample(nodeConditionContentArb, 100).join("\n");
    expect(nodes).toContain('"status": "True"');
    expect(nodes).toContain('"status": "False"');
  });

  it("rollout scenarios cover boundary offsets, null changeCause, decoys and every ownership form", () => {
    const samples = fc.sample(rolloutScenarioArb, 300);
    expect(samples.some((s) => s.owner.changeCause === null)).toBe(true);
    const offsets = new Set<number>();
    for (const s of samples) {
      const base = Date.parse(s.owner.creationTimestamp) / 1000;
      const times = [
        ...s.warningEvents.map((e) => (JSON.parse(e) as { firstTimestamp: string }).firstTimestamp),
        ...s.containerStatuses.map(
          (c) => (JSON.parse(c) as { state: { terminated: { finishedAt: string } } }).state.terminated.finishedAt,
        ),
      ];
      for (const t of times) offsets.add(Date.parse(t) / 1000 - base);
      expect(s.releaseSeconds).toBe(s.owner.changeCause === null ? null : base);
    }
    for (const o of [-1, 0, 600, 601]) expect(offsets.has(o)).toBe(true);
    expect(samples.some((s) => s.decoys.some((d) => d.creationTimestamp < s.owner.creationTimestamp))).toBe(true);
    expect(samples.some((s) => s.decoys.some((d) => d.creationTimestamp > s.owner.creationTimestamp))).toBe(true);
    expect(samples.some((s) => s.decoys.some((d) => d.revision > s.owner.revision))).toBe(true);
    expect(new Set(samples.map((s) => s.ownership))).toEqual(new Set(["owner_reference", "pod_name_prefix", "unowned"]));
    expect(samples.some((s) => s.ownership !== "pod_name_prefix" && s.trigger !== "pod_deleted")).toBe(true);
    expect(samples.some((s) => s.containerStatuses.length > 0)).toBe(true);
  });

  it("rollout scenarios: the owner is never a decoy and decoys never match the pod name", () => {
    fc.assert(
      fc.property(rolloutScenarioArb, (s) => {
        expect(s.podName.startsWith(`${s.owner.name}-`)).toBe(true);
        expect(s.decoys.map((d) => d.name)).not.toContain(s.owner.name);
        expect(new Set(s.decoys.map((d) => d.name)).size).toBe(s.decoys.length);
        for (const d of s.decoys) expect(namePrefixOwns(s.podName, d.name)).toBe(false);

        const listed = (JSON.parse(s.rollout) as { replicaSets: { name: string }[] }).replicaSets.map((r) => r.name);
        expect(listed.includes(s.owner.name)).toBe(s.ownership !== "unowned");
        for (const d of s.decoys) expect(listed).toContain(d.name);
        if (s.ownership === "unowned") expect(s.decoys.length).toBeGreaterThan(0);

        if (s.ownership === "pod_name_prefix") {
          expect(s.trigger).toBe("pod_deleted");
          expect(s.ownerReferences).toEqual([]);
          expect(namePrefixOwns(s.podName, s.owner.name)).toBe(true);
        } else {
          expect(s.ownerReferences).toEqual([expect.objectContaining({ kind: "ReplicaSet", name: s.owner.name })]);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("withRolloutScenario produces valid bundles with the scenario's pod and trigger", () => {
    fc.assert(
      fc.property(validBundleArb(), rolloutScenarioArb, (base, s) => {
        const bundle = withRolloutScenario(base, s);
        expect(parseBundle(JSON.parse(JSON.stringify(bundle))).success).toBe(true);
        expect(bundle.pod.name).toBe(s.podName);
        expect(bundle.pod.ownerReferences).toEqual(s.ownerReferences);
        expect(bundle.trigger).toBe(s.trigger);
      }),
      { numRuns: 100 },
    );
  });
});
