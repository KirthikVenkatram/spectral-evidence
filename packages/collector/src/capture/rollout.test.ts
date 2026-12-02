import { describe, expect, it, vi } from "vitest";
import { KubeApiError } from "../kubeClient.js";
import {
  buildDeployment,
  buildPod,
  buildReplicaSet,
  mockKubeClient,
  NAMESPACE,
} from "../test-helpers.js";
import { captureRollout } from "./rollout.js";

const DEP_UID = "5a1e0000-0000-4000-8000-0000000000d1";
const rsOwner = { kind: "ReplicaSet", name: "grimstone-web-5d4f", uid: "rs-uid" };

function chainClient(rsList = [buildReplicaSet()]) {
  return mockKubeClient({
    getReplicaSet: vi.fn(() => Promise.resolve(buildReplicaSet())),
    getDeployment: vi.fn(() => Promise.resolve(buildDeployment())),
    listReplicaSetsOwnedBy: vi.fn(() => Promise.resolve(rsList)),
  });
}

describe("captureRollout", () => {
  it("follows Pod -> ReplicaSet -> Deployment and orders newest revision first (numeric)", async () => {
    const client = chainClient([
      buildReplicaSet({ name: "a", revision: 2, changeCause: "bump image" }),
      buildReplicaSet({ name: "b", revision: 10, creationTimestamp: new Date("2026-10-31T23:05:00Z") }),
      buildReplicaSet({ name: "c", revision: 9 }),
    ]);
    const pod = buildPod({ owner: rsOwner });
    const res = await captureRollout(client, NAMESPACE, pod, undefined, new Date("2026-10-31T23:12:10Z"));

    expect(res.missing).toEqual([]);
    expect(res.evidence).toHaveLength(1);
    const item = res.evidence[0]!;
    expect(item.kind).toBe("rollout");
    expect(item.capturedAt).toBe("2026-10-31T23:12:10Z");
    const content = JSON.parse(item.content) as {
      deployment: string;
      replicaSets: { name: string; revision: number; changeCause: string | null; creationTimestamp: string }[];
    };
    expect(content.deployment).toBe("grimstone-web");
    expect(content.replicaSets.map((r) => r.name)).toEqual(["b", "c", "a"]);
    expect(content.replicaSets[0]).toEqual({
      name: "b",
      revision: 10,
      changeCause: null,
      creationTimestamp: "2026-10-31T23:05:00Z",
    });
    expect(content.replicaSets[2]!.changeCause).toBe("bump image");
    expect(client.getReplicaSet).toHaveBeenCalledWith(NAMESPACE, rsOwner.name);
    expect(client.listReplicaSetsOwnedBy).toHaveBeenCalledWith(NAMESPACE, DEP_UID);
  });

  it("reads the --deployment Deployment when the pod is gone", async () => {
    const client = chainClient();
    const res = await captureRollout(client, NAMESPACE, { notFound: true }, "grimstone-web");
    expect(res.evidence).toHaveLength(1);
    expect(res.missing).toEqual([]);
    expect(client.getDeployment).toHaveBeenCalledWith(NAMESPACE, "grimstone-web");
    expect(client.getReplicaSet).not.toHaveBeenCalled();
  });

  it("records missing evidence for a deleted pod with no --deployment", async () => {
    const res = await captureRollout(mockKubeClient(), NAMESPACE, { notFound: true }, undefined);
    expect(res.evidence).toEqual([]);
    expect(res.missing).toEqual([
      { kind: "rollout", reason: "no Deployment specified and pod no longer exists" },
    ]);
  });

  it("records missing evidence stating no controller owner exists", async () => {
    const res = await captureRollout(mockKubeClient(), NAMESPACE, buildPod({ owner: null }), undefined);
    expect(res.evidence).toEqual([]);
    expect(res.missing).toHaveLength(1);
    expect(res.missing[0]!.kind).toBe("rollout");
    expect(res.missing[0]!.reason).toContain("no controller owner");
  });

  it("uses --deployment when the pod has no controller owner", async () => {
    const client = chainClient();
    const res = await captureRollout(client, NAMESPACE, buildPod({ owner: null }), "grimstone-web");
    expect(res.evidence).toHaveLength(1);
  });

  it("names the ReplicaSet and API reason when the ReplicaSet read fails", async () => {
    const client = mockKubeClient({
      getReplicaSet: () => Promise.reject(new KubeApiError("replicasets.apps is forbidden", 403)),
    });
    const res = await captureRollout(client, NAMESPACE, buildPod({ owner: rsOwner }), undefined);
    expect(res.evidence).toEqual([]);
    expect(res.missing[0]!.reason).toContain(rsOwner.name);
    expect(res.missing[0]!.reason).toContain("replicasets.apps is forbidden");
  });

  it("names the Deployment and API reason when the Deployment read fails", async () => {
    const client = mockKubeClient({
      getDeployment: () => Promise.reject(new KubeApiError("deployments.apps \"grimstone-web\" not found", 404)),
    });
    const res = await captureRollout(client, NAMESPACE, { notFound: true }, "grimstone-web");
    expect(res.missing[0]!.reason).toContain("Deployment grimstone-web");
    expect(res.missing[0]!.reason).toContain("not found");
  });

  it("names the Deployment and API reason when listing ReplicaSets fails", async () => {
    const client = mockKubeClient({
      getDeployment: () => Promise.resolve(buildDeployment()),
      listReplicaSetsOwnedBy: () => Promise.reject(new KubeApiError("Forbidden", 403)),
    });
    const res = await captureRollout(client, NAMESPACE, { notFound: true }, "grimstone-web");
    expect(res.missing[0]!.reason).toContain("grimstone-web");
    expect(res.missing[0]!.reason).toContain("Forbidden");
  });
});
