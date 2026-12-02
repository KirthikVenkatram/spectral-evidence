import { describe, expect, it, vi } from "vitest";
import { KubeApiError } from "../kubeClient.js";
import { buildNode, buildPod, mockKubeClient, NODE_NAME } from "../test-helpers.js";
import { captureNodeCondition } from "./nodeCondition.js";

describe("captureNodeCondition", () => {
  it("captures every node condition as one item", async () => {
    const getNode = vi.fn(() => Promise.resolve(buildNode({ ready: false })));
    const client = mockKubeClient({ getNode });
    const res = await captureNodeCondition(client, buildPod(), new Date("2026-10-31T23:12:10Z"));
    expect(getNode).toHaveBeenCalledWith(NODE_NAME);
    expect(res.missing).toEqual([]);
    expect(res.evidence).toHaveLength(1);
    const item = res.evidence[0]!;
    expect(item.kind).toBe("node_condition");
    expect(item.capturedAt).toBe("2026-10-31T23:12:10Z");
    const content = JSON.parse(item.content) as { conditions: Record<string, unknown>[] };
    expect(content.conditions).toHaveLength(2);
    expect(content.conditions[0]).toEqual({
      type: "Ready",
      status: "False",
      reason: "KubeletNotReady",
      message: "container runtime is down",
      lastTransitionTime: "2026-10-31T22:00:00Z",
    });
  });

  it("records missing evidence when the pod is gone", async () => {
    const getNode = vi.fn();
    const res = await captureNodeCondition(mockKubeClient({ getNode }), { notFound: true });
    expect(res.evidence).toEqual([]);
    expect(res.missing).toHaveLength(1);
    expect(res.missing[0]!.kind).toBe("node_condition");
    expect(res.missing[0]!.reason).toMatch(/no longer exists/);
    expect(getNode).not.toHaveBeenCalled();
  });

  it("records missing evidence when the pod is unscheduled", async () => {
    const res = await captureNodeCondition(mockKubeClient(), buildPod({ nodeName: null }));
    expect(res.evidence).toEqual([]);
    expect(res.missing[0]!.kind).toBe("node_condition");
    expect(res.missing[0]!.reason).toMatch(/not scheduled/);
  });

  it("records the API reason when the node read fails", async () => {
    const client = mockKubeClient({
      getNode: () => Promise.reject(new KubeApiError("nodes is forbidden", 403)),
    });
    const res = await captureNodeCondition(client, buildPod());
    expect(res.evidence).toEqual([]);
    expect(res.missing[0]!.kind).toBe("node_condition");
    expect(res.missing[0]!.reason).toContain("nodes is forbidden");
  });
});
