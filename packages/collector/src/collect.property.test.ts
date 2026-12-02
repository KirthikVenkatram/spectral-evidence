import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { parseBundle, verifyManifest } from "@spectral/schema";
import {
  containerStatusArb,
  eventRecordArb,
  logOutcomeArb,
  replicaSetAnnotationsArb,
  type LogOutcome,
  type RsAnnotations,
} from "./arbitraries.js";
import { runCollection } from "./collect.js";
import { KubeApiError, type CoreV1Event, type KubeClient, type V1Pod } from "./kubeClient.js";
import {
  NAMESPACE,
  buildDeployment,
  buildEvent,
  buildNode,
  buildPod,
  buildReplicaSet,
  mockKubeClient,
  type Scenario,
} from "./test-helpers.js";
import { writeBundleFile } from "./write.js";

type TriggerKind = "pod_deleted" | "image_pull_failure" | "container_terminated" | "pod_failed";
type Fallible<T> = { ok: true; value: T } | { ok: false; reason: string };

interface World {
  scenario: Scenario;
  trigger: TriggerKind;
  extraStatuses: NonNullable<NonNullable<V1Pod["status"]>["containerStatuses"]>;
  logs: LogOutcome[];
  events: CoreV1Event[];
  hasOwner: boolean;
  rolloutReadFails: string | null;
  replicaSets: RsAnnotations[];
  deploymentFlag: boolean;
  node: Fallible<{ ready: boolean }>;
  neighbors: Fallible<number>;
  unscheduled: boolean;
}

const reasonArb = fc.stringMatching(/^[a-z][a-z ]{4,30}[a-z]$/);

function fallible<T>(value: fc.Arbitrary<T>): fc.Arbitrary<Fallible<T>> {
  return fc.oneof(
    value.map((v): Fallible<T> => ({ ok: true, value: v })),
    reasonArb.map((reason): Fallible<T> => ({ ok: false, reason })),
  );
}

const worldArb: fc.Arbitrary<World> = fc.record({
  scenario: fc.constantFrom<Scenario>("image-ghost", "oom-ghost", "probe-ghost"),
  trigger: fc.constantFrom<TriggerKind>("pod_deleted", "image_pull_failure", "container_terminated", "pod_failed"),
  extraStatuses: fc.array(containerStatusArb, { maxLength: 2 }),
  logs: fc.array(logOutcomeArb, { minLength: 1, maxLength: 4 }),
  events: fc.array(eventRecordArb, { maxLength: 4 }),
  hasOwner: fc.boolean(),
  rolloutReadFails: fc.option(reasonArb, { nil: null }),
  replicaSets: fc.array(replicaSetAnnotationsArb, { maxLength: 3 }),
  deploymentFlag: fc.boolean(),
  node: fallible(fc.record({ ready: fc.boolean() })),
  neighbors: fallible(fc.nat(3)),
  unscheduled: fc.boolean(),
});

const POD_UID = "5a1e0000-0000-4000-8000-000000000001";
const DEPLOYMENT_UID = "5a1e0000-0000-4000-8000-0000000000d1";

function buildWorldPod(w: World): V1Pod | null {
  if (w.trigger === "pod_deleted") return null;
  const pod = buildPod({
    scenario: w.scenario,
    name: "subject",
    uid: POD_UID,
    ...(w.unscheduled ? { nodeName: null } : {}),
    owner: w.hasOwner ? { kind: "ReplicaSet", name: "grimstone-web-5d4f", uid: "5a1e0000-0000-4000-8000-0000000000a1" } : null,
  });
  const base = pod.status?.containerStatuses ?? [];
  const extra = w.extraStatuses.map((s, i) => ({ ...s, name: `x${i}-${s.name}` }));
  const first = base[0]!;
  let shaped = first;
  if (w.trigger === "image_pull_failure") {
    shaped = { ...first, state: { waiting: { reason: "ImagePullBackOff", message: "back-off pulling image" } } };
    delete shaped.lastState;
  } else if (w.trigger === "pod_failed") {
    shaped = { ...first, state: { running: { startedAt: new Date("2026-10-31T23:00:00Z") } } };
    delete shaped.lastState;
  } else {
    shaped = {
      ...first,
      state: { waiting: { reason: "CrashLoopBackOff", message: "back-off restarting failed container" } },
      lastState: {
        terminated: { exitCode: 1, reason: "Error", startedAt: new Date("2026-10-31T23:00:00Z"), finishedAt: new Date("2026-10-31T23:00:01Z") },
      },
    };
  }
  // Extra statuses must not change which trigger applies.
  const neutral = w.trigger === "image_pull_failure";
  return {
    ...pod,
    status: {
      ...pod.status,
      phase: w.trigger === "pod_failed" ? "Failed" : "Running",
      containerStatuses: [shaped, ...(neutral ? extra : [])],
    },
  };
}

function buildClient(w: World, pod: V1Pod | null): KubeClient {
  let logCalls = 0;
  const events = w.events.map((e, i) => {
    const copy = buildEvent({
      name: `ev${i}-${e.metadata?.name ?? "x"}`,
      podName: "subject",
      podUid: POD_UID,
      type: e.type === "Normal" ? "Normal" : "Warning",
      reason: e.reason ?? "BackOff",
      message: e.message ?? "",
      firstTimestamp: e.firstTimestamp instanceof Date ? e.firstTimestamp : null,
      lastTimestamp: e.lastTimestamp instanceof Date ? e.lastTimestamp : null,
      eventTime: e.eventTime instanceof Date ? e.eventTime : null,
      creationTimestamp: e.metadata?.creationTimestamp instanceof Date ? e.metadata.creationTimestamp : new Date("2026-10-31T23:11:05Z"),
    });
    return copy;
  });
  const replicaSets = w.replicaSets.map((a, i) =>
    buildReplicaSet({
      name: `rs-${i}`,
      revision: a.revision,
      changeCause: a.changeCause,
      deploymentUid: DEPLOYMENT_UID,
    }),
  );
  const rolloutFail = w.rolloutReadFails;
  return mockKubeClient({
    getPod: () => Promise.resolve(pod ?? { notFound: true }),
    getPodLog: () => {
      const outcome = w.logs[logCalls++ % w.logs.length]!;
      if (outcome.kind === "error") return Promise.reject(new KubeApiError(outcome.reason, 400));
      return Promise.resolve(outcome.body);
    },
    listEvents: () => Promise.resolve(events),
    getReplicaSet: () =>
      rolloutFail !== null
        ? Promise.reject(new KubeApiError(rolloutFail, 500))
        : Promise.resolve(buildReplicaSet({ name: "grimstone-web-5d4f", deploymentUid: DEPLOYMENT_UID })),
    getDeployment: () =>
      rolloutFail !== null
        ? Promise.reject(new KubeApiError(rolloutFail, 500))
        : Promise.resolve(buildDeployment({ uid: DEPLOYMENT_UID })),
    listReplicaSetsOwnedBy: () => Promise.resolve(replicaSets),
    getNode: () =>
      w.node.ok ? Promise.resolve(buildNode({ ready: w.node.value.ready })) : Promise.reject(new KubeApiError(w.node.reason, 500)),
    listPods: () => {
      if (!w.neighbors.ok) return Promise.reject(new KubeApiError(w.neighbors.reason, 500));
      const n = w.neighbors.value;
      return Promise.resolve(
        Array.from({ length: n }, (_, i) => buildPod({ scenario: "probe-ghost", name: `neighbor-${i}`, uid: `5a1e0000-0000-4000-8000-00000000010${i}` })),
      );
    },
  });
}

const tempDirs: string[] = [];
afterAll(async () => {
  await Promise.all(tempDirs.map((d) => rm(d, { recursive: true, force: true })));
});

describe("collector end-to-end properties (mocked cluster)", () => {
  // Feature: collector, Property 4: Assembled bundles always pass validation and round-trip through disk
  // **Validates: Requirements 3.1, 11.7, 14.1, 14.2, 14.3, 14.7, 16.8**
  it("Property 4: assembled bundles always pass validation and round-trip through disk", async () => {
    const dir = await mkdtemp(join(tmpdir(), "spectral-collect-prop-"));
    tempDirs.push(dir);
    let n = 0;
    await fc.assert(
      fc.asyncProperty(worldArb, async (w) => {
        const pod = buildWorldPod(w);
        const client = buildClient(w, pod);
        const result = await runCollection(
          {
            context: "synthetic",
            namespace: NAMESPACE,
            pod: "subject",
            logTail: 50,
            ...(pod === null && w.deploymentFlag ? { deployment: "grimstone-web" } : {}),
          },
          client,
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const parsed = parseBundle(result.bundle);
        expect(parsed.success).toBe(true);
        if (!parsed.success) return;
        expect(verifyManifest(parsed.data).ok).toBe(true);
        expect(result.bundle.trigger).toBe(w.trigger);

        const file = join(dir, `bundle-${n++}.json`);
        await writeBundleFile(file, result.bundle);
        const reread: unknown = JSON.parse(await readFile(file, "utf8"));
        const reparsed = parseBundle(reread);
        expect(reparsed.success).toBe(true);
        if (!reparsed.success) return;
        expect(verifyManifest(reparsed.data).ok).toBe(true);
        expect(reparsed.data).toEqual(result.bundle);
        await rm(file, { force: true });
      }),
      { numRuns: 100 },
    );
  });
});

type FailKind = "event" | "logs" | "node_condition" | "neighbor_pod" | "rollout";
const FAIL_KINDS: readonly FailKind[] = ["event", "logs", "node_condition", "neighbor_pod", "rollout"];

// Words contain no secret patterns (no "bearer", "token=", etc.), so redaction leaves them unchanged.
const SAFE_WORDS = ["connection", "refused", "timeout", "forbidden", "apiserver", "unavailable", "etcd", "overloaded", "gateway", "denied"];
const simulatedReasonArb = fc
  .array(fc.constantFrom(...SAFE_WORDS), { minLength: 2, maxLength: 4 })
  .map((words) => words.join(" "));

describe("collector partial-failure isolation (mocked cluster)", () => {
  // Feature: collector, Property 10: Partial capture failures are isolated and recorded
  // **Validates: Requirements 15.1, 15.3**
  it("Property 10: partial capture failures are isolated and recorded", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.subarray([...FAIL_KINDS], { minLength: 1 }),
        simulatedReasonArb,
        fc.boolean(),
        async (failing, reason, rolloutFailsOnDeployment) => {
          const fails = (k: FailKind): boolean => failing.includes(k);
          const fail = (): Promise<never> => Promise.reject(new KubeApiError(reason, 500));
          const pod = buildPod({
            scenario: "oom-ghost",
            name: "subject",
            uid: POD_UID,
            owner: { kind: "ReplicaSet", name: "grimstone-web-5d4f", uid: "5a1e0000-0000-4000-8000-0000000000a1" },
          });
          const client = mockKubeClient({
            getPod: () => Promise.resolve(pod),
            getPodLog: () => (fails("logs") ? fail() : Promise.resolve("synthetic log line")),
            listEvents: () =>
              fails("event") ? fail() : Promise.resolve([buildEvent({ podName: "subject", podUid: POD_UID })]),
            getReplicaSet: () =>
              fails("rollout") && !rolloutFailsOnDeployment
                ? fail()
                : Promise.resolve(buildReplicaSet({ name: "grimstone-web-5d4f", deploymentUid: DEPLOYMENT_UID })),
            getDeployment: () =>
              fails("rollout") && rolloutFailsOnDeployment
                ? fail()
                : Promise.resolve(buildDeployment({ uid: DEPLOYMENT_UID })),
            listReplicaSetsOwnedBy: () =>
              Promise.resolve([buildReplicaSet({ name: "rs-0", deploymentUid: DEPLOYMENT_UID })]),
            getNode: () => (fails("node_condition") ? fail() : Promise.resolve(buildNode())),
            listPods: () =>
              fails("neighbor_pod")
                ? fail()
                : Promise.resolve([buildPod({ scenario: "probe-ghost", name: "neighbor-0", uid: "5a1e0000-0000-4000-8000-000000000100" })]),
          });

          const result = await runCollection(
            { context: "synthetic", namespace: NAMESPACE, pod: "subject", logTail: 50 },
            client,
          );
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const { bundle } = result;

          const failingKinds = new Set<string>(
            failing.flatMap((k) => (k === "logs" ? ["current_logs", "previous_logs"] : [k])),
          );
          const allKinds = [
            "container_status",
            "pod_spec",
            "event",
            "current_logs",
            "previous_logs",
            "node_condition",
            "neighbor_pod",
            "rollout",
          ];
          for (const kind of allKinds) {
            const captured = bundle.evidence.some((e) => e.kind === kind);
            const missing = bundle.missingEvidence.filter((m) => m.kind === kind);
            if (failingKinds.has(kind)) {
              expect(captured).toBe(false);
              expect(missing.length).toBeGreaterThan(0);
              for (const m of missing) expect(m.reason).toContain(reason);
            } else {
              expect(captured).toBe(true);
              expect(missing).toHaveLength(0);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
