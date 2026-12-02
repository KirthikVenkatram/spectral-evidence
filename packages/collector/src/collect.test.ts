import { describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { runCollection } from "./collect.js";
import { ClusterUnreachableError, KubeApiError, type KubeClient } from "./kubeClient.js";
import {
  buildDeployment,
  buildEvent,
  buildPod,
  buildReplicaSet,
  mockKubeClient,
  NAMESPACE,
} from "./test-helpers.js";

const opts = { context: "kind-test", namespace: NAMESPACE, pod: "ghost-1", logTail: 200 };

function client(overrides: Partial<KubeClient> = {}): KubeClient {
  return mockKubeClient(overrides);
}

async function collect(overrides: Partial<KubeClient>, extra: Partial<typeof opts & { deployment: string }> = {}) {
  const result = await runCollection({ ...opts, ...extra }, client(overrides));
  if (!result.ok) throw new Error(`expected ok result, got ${result.step}: ${result.message}`);
  return result;
}

const kinds = (b: EvidenceBundle) => b.evidence.map((e) => e.kind);
const missingKinds = (b: EvidenceBundle) => b.missingEvidence.map((m) => m.kind);

describe("runCollection smoke", () => {
  it("collects a deleted pod into a valid bundle", async () => {
    const result = await runCollection(opts, client());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.trigger).toBe("pod_deleted");
      expect(result.bundle.pod.uid).toBe("unknown");
    }
  });

  it("fails without throwing when no failure condition exists", async () => {
    const result = await runCollection(
      opts,
      client({ getPod: async () => ({ metadata: { name: "ghost-1", uid: "u" }, status: { phase: "Running" } }) }),
    );
    expect(result.ok).toBe(false);
  });
});

describe("runCollection deleted pod", () => {
  const events = [
    buildEvent({ name: "ghost-1.a", podName: "ghost-1", podUid: "uid-ghost-1" }),
    buildEvent({ name: "other.a", podName: "other-pod", podUid: "uid-other" }),
  ];

  it("captures events by pod name and records missing evidence for the vanished pod", async () => {
    const { bundle } = await collect({ listEvents: async () => events });
    expect(bundle.trigger).toBe("pod_deleted");
    expect(bundle.pod).toMatchObject({ name: "ghost-1", uid: "uid-ghost-1", node: null, labels: {}, ownerReferences: [] });
    expect(kinds(bundle)).toEqual(["event"]);
    expect(bundle.evidence[0]?.content).toContain("ghost-1");
    expect(bundle.evidence[0]?.content).not.toContain("other-pod");
    for (const kind of ["container_status", "previous_logs", "current_logs", "pod_spec", "node_condition"]) {
      const m = bundle.missingEvidence.find((x) => x.kind === kind);
      expect(m?.reason).toContain("pod no longer exists");
    }
    expect(bundle.missingEvidence.find((x) => x.kind === "rollout")?.reason).toContain(
      "no Deployment specified and pod no longer exists",
    );
  });

  it("captures the rollout when a deployment is given", async () => {
    const { bundle } = await collect(
      {
        listEvents: async () => events,
        getDeployment: async () => buildDeployment(),
        listReplicaSetsOwnedBy: async () => [
          buildReplicaSet({ name: "rs-1", revision: 1 }),
          buildReplicaSet({ name: "rs-2", revision: 2, changeCause: "bad image" }),
        ],
      },
      { deployment: "grimstone-web" },
    );
    expect(kinds(bundle)).toContain("rollout");
    expect(missingKinds(bundle)).not.toContain("rollout");
    const rollout = bundle.evidence.find((e) => e.kind === "rollout");
    expect(rollout?.content).toContain("bad image");
  });
});

describe("runCollection triggers end to end", () => {
  it("image_pull_failure from an image-ghost pod", async () => {
    const pod = buildPod({ scenario: "image-ghost", name: "ghost-1" });
    const { bundle } = await collect({ getPod: async () => pod });
    expect(bundle.trigger).toBe("image_pull_failure");
    expect(bundle.pod.name).toBe("ghost-1");
    expect(kinds(bundle)).toContain("container_status");
    expect(kinds(bundle)).toContain("pod_spec");
    expect(bundle.evidence.find((e) => e.kind === "container_status")?.content).toContain("ImagePullBackOff");
    // No termination was observed.
    expect(bundle.evidence.every((e) => e.timing === "unknown")).toBe(true);
  });

  it("container_terminated from an oom-ghost pod, with timing after_termination", async () => {
    const pod = buildPod({ scenario: "oom-ghost", name: "ghost-1" });
    const { bundle } = await collect({
      getPod: async () => pod,
      getPodLog: async (_ns, _p, _c, o) => (o.previous ? "oom previous output" : "current output"),
    });
    expect(bundle.trigger).toBe("container_terminated");
    expect(kinds(bundle)).toEqual(expect.arrayContaining(["container_status", "current_logs", "previous_logs", "pod_spec"]));
    expect(bundle.evidence.find((e) => e.kind === "container_status")?.content).toContain("OOMKilled");
    expect(bundle.evidence.every((e) => e.timing === "after_termination")).toBe(true);
  });

  it("container_terminated from a probe-ghost pod", async () => {
    const pod = buildPod({ scenario: "probe-ghost", name: "ghost-1" });
    const { bundle } = await collect({ getPod: async () => pod });
    expect(bundle.trigger).toBe("container_terminated");
    expect(bundle.evidence.find((e) => e.kind === "pod_spec")?.content).toContain("/healthz");
  });

  it("pod_failed when the phase is Failed and no earlier trigger applies", async () => {
    const pod = buildPod({ scenario: "oom-ghost", name: "ghost-1" });
    const cs = pod.status?.containerStatuses?.[0];
    if (!cs || !pod.status) throw new Error("fixture");
    pod.status.phase = "Failed";
    cs.state = { terminated: { exitCode: 1, reason: "Error" } };
    delete cs.lastState;
    const { bundle } = await collect({ getPod: async () => pod });
    expect(bundle.trigger).toBe("pod_failed");
  });

  it("returns a failure and no bundle when the pod shows no failure condition", async () => {
    const pod = buildPod({ scenario: "oom-ghost", name: "ghost-1" });
    if (!pod.status) throw new Error("fixture");
    pod.status.phase = "Running";
    pod.status.containerStatuses = [
      { name: "hog", image: "x", imageID: "", ready: true, restartCount: 0, state: { running: {} } },
    ];
    const result = await runCollection(opts, client({ getPod: async () => pod }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.step).toBe("select trigger");
      expect(result.message).toContain("no failure condition");
      expect(result.message).toContain("no Bundle was written");
    }
  });
});

describe("runCollection image_pull_failure completeness", () => {
  it("records each of container_status, previous_logs and current_logs as captured or missing, never both", async () => {
    const pod = buildPod({ scenario: "image-ghost", name: "ghost-1" });
    const { bundle } = await collect({
      getPod: async () => pod,
      getPodLog: async (_ns, _p, _c, o) => {
        if (o.previous) throw new KubeApiError("previous terminated container not found", 400);
        return "waiting to start output";
      },
    });
    expect(bundle.trigger).toBe("image_pull_failure");
    for (const kind of ["container_status", "previous_logs", "current_logs"] as const) {
      const captured = kinds(bundle).includes(kind);
      const missing = missingKinds(bundle).includes(kind);
      expect(captured !== missing, `${kind} must be captured xor missing`).toBe(true);
    }
    expect(kinds(bundle)).toContain("current_logs");
    expect(missingKinds(bundle)).toContain("previous_logs");
    expect(bundle.missingEvidence.find((m) => m.kind === "previous_logs")?.reason).toContain(
      "previous terminated container not found",
    );
  });

  it("records both log kinds as missing when no logs can be read, keeping container_status captured", async () => {
    const pod = buildPod({ scenario: "image-ghost", name: "ghost-1" });
    const { bundle } = await collect({
      getPod: async () => pod,
      getPodLog: async () => {
        throw new KubeApiError("container is waiting to start", 400);
      },
    });
    expect(kinds(bundle)).toContain("container_status");
    expect(missingKinds(bundle)).not.toContain("container_status");
    for (const kind of ["previous_logs", "current_logs"] as const) {
      expect(kinds(bundle)).not.toContain(kind);
      expect(bundle.missingEvidence.find((m) => m.kind === kind)?.reason).toContain("container is waiting to start");
    }
  });
});

describe("runCollection errors", () => {
  it("fails with the reason on a non-not-found pod read error", async () => {
    const result = await runCollection(
      opts,
      client({
        getPod: async () => {
          throw new KubeApiError("pods \"ghost-1\" is forbidden", 403);
        },
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.step).toBe("read pod");
      expect(result.message).toContain("pods \"ghost-1\" is forbidden");
    }
  });

  it("fails on an unreachable API", async () => {
    const result = await runCollection(
      opts,
      client({
        getPod: async () => {
          throw new ClusterUnreachableError("connect ECONNREFUSED 127.0.0.1:6443");
        },
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("unreachable");
      expect(result.message).toContain("ECONNREFUSED");
    }
  });
});

describe("runCollection partial failures", () => {
  it("records a failing capturer as MissingEvidence and continues with the others", async () => {
    const pod = buildPod({ scenario: "oom-ghost", name: "ghost-1" });
    const { bundle } = await collect({
      getPod: async () => pod,
      getPodLog: async () => "some log line",
      listEvents: async () => {
        throw new KubeApiError("events is forbidden", 403);
      },
      listPods: async () => {
        throw new KubeApiError("pods list timed out", 500);
      },
    });
    expect(bundle.trigger).toBe("container_terminated");
    expect(bundle.missingEvidence.find((m) => m.kind === "event")?.reason).toContain("events is forbidden");
    expect(bundle.missingEvidence.find((m) => m.kind === "neighbor_pod")?.reason).toContain("pods list timed out");
    expect(kinds(bundle)).toEqual(expect.arrayContaining(["container_status", "current_logs", "pod_spec"]));
  });
});
