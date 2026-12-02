import { describe, expect, it } from "vitest";
import { KubeApiError } from "../kubeClient.js";
import { buildPod, mockKubeClient, NAMESPACE } from "../test-helpers.js";
import { captureNeighborPods } from "./neighborPods.js";

describe("captureNeighborPods", () => {
  it("emits one item per other pod, excluding the target", async () => {
    const client = mockKubeClient({
      listPods: () =>
        Promise.resolve([
          buildPod({ scenario: "oom-ghost" }),
          buildPod({ scenario: "image-ghost" }),
          buildPod({ scenario: "probe-ghost" }),
        ]),
    });
    const res = await captureNeighborPods(client, NAMESPACE, "oom-ghost", new Date("2026-10-31T23:12:10Z"));
    expect(res.missing).toEqual([]);
    expect(res.evidence).toHaveLength(2);
    expect(res.evidence.every((e) => e.kind === "neighbor_pod")).toBe(true);
    const content = JSON.parse(res.evidence[0]!.content) as {
      name: string;
      phase: string;
      containers: Record<string, unknown>[];
    };
    expect(content).toEqual({
      name: "image-ghost",
      phase: "Pending",
      containers: [{ name: "ghost", ready: false, restartCount: 0, reason: "ImagePullBackOff" }],
    });
  });

  it("reports a terminated reason and null when running", async () => {
    const dead = buildPod({ name: "dead" });
    dead.status!.containerStatuses = [
      {
        name: "a",
        image: "x",
        imageID: "",
        ready: false,
        restartCount: 2,
        state: { terminated: { exitCode: 137, reason: "OOMKilled" } },
      },
      { name: "b", image: "x", imageID: "", ready: true, restartCount: 0, state: { running: {} } },
    ];
    const client = mockKubeClient({ listPods: () => Promise.resolve([dead]) });
    const res = await captureNeighborPods(client, NAMESPACE, "target");
    const content = JSON.parse(res.evidence[0]!.content) as { containers: { reason: string | null }[] };
    expect(content.containers.map((c) => c.reason)).toEqual(["OOMKilled", null]);
  });

  it("records missing evidence when no neighbors exist", async () => {
    const client = mockKubeClient({ listPods: () => Promise.resolve([buildPod({ name: "target" })]) });
    const res = await captureNeighborPods(client, NAMESPACE, "target");
    expect(res.evidence).toEqual([]);
    expect(res.missing).toHaveLength(1);
    expect(res.missing[0]!.kind).toBe("neighbor_pod");
    expect(res.missing[0]!.reason).toContain("no neighbor pods exist");
  });

  it("records the API reason when the list fails", async () => {
    const client = mockKubeClient({
      listPods: () => Promise.reject(new KubeApiError("pods is forbidden", 403)),
    });
    const res = await captureNeighborPods(client, NAMESPACE, "target");
    expect(res.evidence).toEqual([]);
    expect(res.missing[0]!.kind).toBe("neighbor_pod");
    expect(res.missing[0]!.reason).toContain("pods is forbidden");
  });
});
