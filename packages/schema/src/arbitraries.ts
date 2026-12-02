import fc from "fast-check";
import type { EvidenceBundle } from "./bundle.js";
import type { EvidenceItem, MissingEvidence } from "./evidence.js";
import { hashContent } from "./hash.js";
import { EVIDENCE_KINDS, TIMINGS, TRIGGERS, type EvidenceKind, type Trigger } from "./primitives.js";

/** fast-check generators for valid bundles. Test-only. All strings are well-formed Unicode. */

const text = (minLength = 0) => fc.string({ unit: "grapheme", minLength, maxLength: 40 });

const isoTimestamp = fc
  .date({ min: new Date("2020-01-01T00:00:00Z"), max: new Date("2030-01-01T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString());

const eventContent = fc
  .record({
    type: fc.constantFrom("Normal", "Warning"),
    reason: text(1),
    message: text(),
    first: fc.option(isoTimestamp, { nil: null }),
    last: fc.option(isoTimestamp, { nil: null }),
    time: fc.option(isoTimestamp, { nil: null }),
    anchor: isoTimestamp,
    count: fc.nat(20),
  })
  .map(({ type, reason, message, first, last, time, anchor, count }) => {
    const allNull = first === null && last === null && time === null;
    return JSON.stringify(
      { type, reason, message, count, firstTimestamp: allNull ? anchor : first, lastTimestamp: last, eventTime: time },
      null,
      2,
    );
  });

const evidenceItem = (id: string): fc.Arbitrary<EvidenceItem> =>
  fc
    .record({
      kind: fc.constantFrom(...EVIDENCE_KINDS),
      source: text(1),
      capturedAt: isoTimestamp,
      timing: fc.constantFrom(...TIMINGS),
      plain: text(),
      event: eventContent,
    })
    .map(({ kind, source, capturedAt, timing, plain, event }) => ({
      id,
      kind,
      source,
      capturedAt,
      timing,
      content: kind === "event" ? event : plain,
    }));

const label = fc.stringMatching(/^[a-z][a-z0-9.-]{0,15}$/);

const pod = fc.record({
  name: label,
  uid: fc.uuid(),
  node: fc.option(label, { nil: null }),
  labels: fc.dictionary(label, label, { maxKeys: 4 }),
  ownerReferences: fc.array(
    fc.record({ apiVersion: label, kind: label, name: label, uid: fc.uuid() }),
    { maxLength: 2 },
  ),
});

const missingEvidence: fc.Arbitrary<MissingEvidence> = fc.record({
  kind: fc.constantFrom(...EVIDENCE_KINDS),
  reason: text(1),
});

const IMAGE_PULL_KINDS: EvidenceKind[] = ["container_status", "previous_logs", "current_logs"];

/**
 * A valid bundle: unique evidence IDs in random order, a manifest derived with `hashContent`,
 * and missingEvidence that satisfies the image-pull rule.
 */
export function validBundleArb(opts: { minEvidence?: number; maxEvidence?: number } = {}): fc.Arbitrary<EvidenceBundle> {
  const { minEvidence = 0, maxEvidence = 8 } = opts;
  return fc
    .uniqueArray(fc.integer({ min: 0, max: 999 }), { minLength: minEvidence, maxLength: maxEvidence })
    .map((nums) => nums.map((n) => `E${String(n).padStart(3, "0")}`))
    .chain((ids) =>
      fc.record({
        evidence: fc.tuple(...ids.map(evidenceItem)) as fc.Arbitrary<EvidenceItem[]>,
        extraMissing: fc.array(missingEvidence, { maxLength: 4 }),
        trigger: fc.constantFrom(...TRIGGERS),
        bundleId: text(1),
        collectedAt: isoTimestamp,
        cluster: text(1),
        namespace: text(1),
        pod,
        redactedCount: fc.nat(1000),
        rulesVersion: text(1),
      }),
    )
    .map((r): EvidenceBundle => {
      const missing = [...r.extraMissing];
      if (r.trigger === "image_pull_failure") {
        for (const kind of IMAGE_PULL_KINDS) {
          if (!r.evidence.some((e) => e.kind === kind) && !missing.some((m) => m.kind === kind)) {
            missing.push({ kind, reason: "Container never started" });
          }
        }
      }
      return {
        schemaVersion: "1.0.0",
        bundleId: r.bundleId,
        collectedAt: r.collectedAt,
        cluster: r.cluster,
        namespace: r.namespace,
        pod: r.pod,
        trigger: r.trigger,
        evidence: r.evidence,
        missingEvidence: missing,
        manifest: {
          algorithm: "sha256",
          entries: r.evidence.map((e) => ({ evidenceId: e.id, sha256: hashContent(e.content) })),
        },
        redaction: { rulesVersion: r.rulesVersion, redactedCount: r.redactedCount },
      };
    });
}

// ---- forced-content arbitraries ----
//
// Each generator returns raw `content` strings shaped like fixtures/captured/*.json, so classifier
// Rules fire reliably in generated cases. Timestamps are whole-second UTC ("2026-12-02T09:43:46Z").

const SECOND_MS = 1000;
const BASE_MIN = Date.parse("2024-01-01T00:00:00Z") / SECOND_MS;
const BASE_MAX = Date.parse("2029-01-01T00:00:00Z") / SECOND_MS;

const isoAt = (epochSeconds: number): string => new Date(epochSeconds * SECOND_MS).toISOString().replace(".000Z", "Z");

/** Whole-second epoch (seconds) well inside the supported range, leaving room for offsets. */
const baseSeconds = fc.integer({ min: BASE_MIN, max: BASE_MAX });

const containerName = fc.constantFrom("app", "web", "worker", "hog", "api");

export type ContainerStatusForcedCase =
  | "oom_killed"
  | "exit_137_no_reason"
  | "exit_137_other_reason"
  | "oom_other_exit_code"
  | "waiting";

/**
 * Raw `container_status` content. Covers OOMKilled, exit code 137 with and without `reason`,
 * both `state.terminated` and `lastState.terminated` placement, and `waiting` blocks.
 */
export const containerStatusContentArb: fc.Arbitrary<string> = fc
  .record({
    name: containerName,
    shape: fc.constantFrom<ContainerStatusForcedCase>(
      "oom_killed",
      "exit_137_no_reason",
      "exit_137_other_reason",
      "oom_other_exit_code",
      "waiting",
    ),
    inLastState: fc.boolean(),
    otherReason: fc.constantFrom("Error", "Completed", "ContainerCannotRun"),
    otherExit: fc.constantFrom(1, 2, 126, 143),
    waitingReason: fc.constantFrom("CrashLoopBackOff", "ErrImagePull", "ImagePullBackOff", "ContainerCreating"),
    started: baseSeconds,
    runSeconds: fc.nat(300),
    restartCount: fc.nat(10),
  })
  .map((r) => {
    const terminated = (exitCode: number, reason?: string) => ({
      exitCode,
      ...(reason === undefined ? {} : { reason }),
      startedAt: isoAt(r.started),
      finishedAt: isoAt(r.started + r.runSeconds),
    });
    let state: Record<string, unknown> | null = null;
    let lastState: Record<string, unknown> | null = null;
    if (r.shape === "waiting") {
      state = {
        waiting: { reason: r.waitingReason, message: `${r.waitingReason}: container ${r.name} cannot start` },
      };
      if (r.inLastState) lastState = { terminated: terminated(137, "OOMKilled") };
    } else {
      const t =
        r.shape === "oom_killed"
          ? terminated(137, "OOMKilled")
          : r.shape === "exit_137_no_reason"
            ? terminated(137)
            : r.shape === "exit_137_other_reason"
              ? terminated(137, r.otherReason)
              : terminated(r.otherExit, "OOMKilled");
      if (r.inLastState) {
        state = { waiting: { reason: "CrashLoopBackOff", message: `back-off restarting failed container=${r.name}` } };
        lastState = { terminated: t };
      } else {
        state = { terminated: t };
      }
    }
    return JSON.stringify({ name: r.name, state, lastState, restartCount: r.restartCount }, null, 2);
  });

export type EventForcedCase = "liveness_unhealthy" | "readiness_unhealthy" | "killing" | "failed_pull" | "other_warning";

const eventJson = (type: "Normal" | "Warning", reason: string, message: string, firstSeconds: number, count: number) =>
  JSON.stringify({
    type,
    reason,
    message,
    firstTimestamp: isoAt(firstSeconds),
    lastTimestamp: isoAt(firstSeconds + count),
    eventTime: null,
    count,
  });

/** Event content for one forced case at `firstSeconds`. Shapes follow the captured fixtures. */
export function forcedEventContent(
  kind: EventForcedCase,
  firstSeconds: number,
  opts: { container?: string; status?: number; count?: number } = {},
): string {
  const container = opts.container ?? "web";
  const status = opts.status ?? 404;
  const count = opts.count ?? 3;
  switch (kind) {
    case "liveness_unhealthy":
      return eventJson("Warning", "Unhealthy", `Liveness probe failed: HTTP probe failed with statuscode: ${status}`, firstSeconds, count);
    case "readiness_unhealthy":
      return eventJson("Warning", "Unhealthy", `Readiness probe failed: HTTP probe failed with statuscode: ${status}`, firstSeconds, count);
    case "killing":
      return eventJson("Normal", "Killing", `Container ${container} failed liveness probe, will be restarted`, firstSeconds, count);
    case "failed_pull":
      return eventJson(
        "Warning",
        "Failed",
        `Failed to pull image "nginx:no-such-tag": rpc error: code = NotFound desc = failed to resolve reference: not found`,
        firstSeconds,
        count,
      );
    case "other_warning":
      return eventJson("Warning", "BackOff", `Back-off restarting failed container ${container}`, firstSeconds, count);
  }
}

/** Raw `event` content for liveness Unhealthy, readiness Unhealthy, Killing, Failed to pull image, or BackOff. */
export const forcedEventContentArb: fc.Arbitrary<string> = fc
  .record({
    kind: fc.constantFrom<EventForcedCase>(
      "liveness_unhealthy",
      "readiness_unhealthy",
      "killing",
      "failed_pull",
      "other_warning",
    ),
    first: baseSeconds,
    container: containerName,
    status: fc.constantFrom(404, 500, 503),
    count: fc.integer({ min: 1, max: 12 }),
  })
  .map((r) => forcedEventContent(r.kind, r.first, r));

const NOISE_LINES = [
  "allocating",
  "/docker-entrypoint.sh: Configuration complete; ready for start up",
  "2026/12/02 09:43:15 [notice] 1#1: using the \"epoll\" event method",
  "2026/12/02 09:43:15 [notice] 1#1: start worker processes",
  "2026/12/02 09:43:28 [notice] 1#1: signal 3 (SIGQUIT) received, shutting down",
  "10.244.0.1 - - [02/Dec/2026:09:43:23 +0000] \"GET /index.html HTTP/1.1\" 200 615 \"-\" \"curl/8.5.0\" \"-\"",
  "2026/12/02 09:43:23 [error] 33#33: *1 open() \"/usr/share/nginx/html/nope\" failed (2: No such file or directory)",
];

/** A noise line: ordinary log output that is not a `kube-probe` 404. */
export const noiseLineArb: fc.Arbitrary<string> = fc.constantFrom(...NOISE_LINES);

/** A `kube-probe` HTTP 404 access-log line in the nginx format seen in probe-ghost. */
export const kubeProbe404LineArb: fc.Arbitrary<string> = fc
  .record({ octet: fc.integer({ min: 1, max: 254 }), version: fc.constantFrom("1.31", "1.37"), path: fc.constantFrom("/nope", "/healthz", "/ready") })
  .map((r) => `10.244.0.${r.octet} - - [02/Dec/2026:09:43:23 +0000] "GET ${r.path} HTTP/1.1" 404 153 "-" "kube-probe/${r.version}" "-"`);

/** Raw log content: noise lines, optionally mixed with kube-probe 404 lines. */
export const logContentArb: fc.Arbitrary<string> = fc
  .record({
    noise: fc.array(noiseLineArb, { minLength: 1, maxLength: 6 }),
    probes: fc.array(kubeProbe404LineArb, { maxLength: 3 }),
    at: fc.nat(),
  })
  .map(({ noise, probes, at }) => {
    const lines = [...noise];
    probes.forEach((p, i) => lines.splice((at + i) % (lines.length + 1), 0, p));
    return lines.join("\n") + "\n";
  });

export type RolloutOwnership = "owner_reference" | "pod_name_prefix" | "unowned";

export type RolloutReplicaSet = {
  name: string;
  revision: number;
  changeCause: string | null;
  /** Whole-second UTC, e.g. "2026-12-02T09:42:58Z". */
  creationTimestamp: string;
};

export type RolloutScenario = {
  /** Raw `rollout` content. Lists the owner (unless `ownership` is "unowned") and every decoy. */
  rollout: string;
  /** Raw Warning `event` content, at offsets from the owner's and the decoys' `creationTimestamp`. */
  warningEvents: string[];
  /** Raw `container_status` content with a non-zero terminated block, at offsets from the owner's `creationTimestamp`. */
  containerStatuses: string[];
  /** Owner `creationTimestamp` in whole epoch seconds when its `changeCause` is non-null, otherwise null. */
  releaseSeconds: number | null;
  /** The ReplicaSet that owns the pod. Absent from `rollout` when `ownership` is "unowned". */
  owner: RolloutReplicaSet;
  /** ReplicaSets listed in `rollout` that do not own the pod and whose names never match the pod name. */
  decoys: RolloutReplicaSet[];
  ownership: RolloutOwnership;
  /** Pod fields the scenario requires (apply with `withRolloutScenario`). */
  podName: string;
  ownerReferences: { apiVersion: string; kind: string; name: string; uid: string }[];
  trigger: Trigger;
};

const OWNER_CAUSES = ["release v2.4.0", "release v2.3.0", "hotfix 1.0.1", "config bump"];
const DECOY_CAUSES = ["release v1.9.0", "rollback to v2.2.0", "canary 7"];
const BOUNDARY_OFFSETS = [-1, 0, 600, 601];

const terminatedStatusContent = (finishedSeconds: number): string =>
  JSON.stringify(
    {
      name: "worker",
      state: {
        terminated: {
          exitCode: 1,
          reason: "Error",
          startedAt: isoAt(finishedSeconds - 30),
          finishedAt: isoAt(finishedSeconds),
        },
      },
      lastState: null,
      restartCount: 1,
    },
    null,
    2,
  );

/**
 * A whole rollout ownership scenario. The owner is `<app>-<hash>` and the pod is `<owner>-<id>`.
 * Ownership comes from `pod.ownerReferences` (any trigger), or from the pod-name prefix alone
 * (`pod_deleted`, no owner references), or the scenario is "unowned": no listed ReplicaSet owns the pod.
 * Decoys have distinct names (their hashes differ in length from the owner's), arbitrary revision,
 * changeCause and creationTimestamp (earlier, later, higher revision), each with a failure in its window.
 * Failures at -1, 0, 600 and 601 seconds from the owner's creation come as Warning events and as
 * terminated container statuses, plus one failure strictly inside the owner's window.
 */
export const rolloutScenarioArb: fc.Arbitrary<RolloutScenario> = fc
  .record({
    app: fc.constantFrom("payments-worker", "checkout", "ledger"),
    hash: fc.stringMatching(/^[a-f0-9]{8,10}$/),
    decoyHashes: fc.uniqueArray(fc.stringMatching(/^[a-f0-9]{5,7}$/), { maxLength: 3 }),
    podId: fc.stringMatching(/^[a-z0-9]{5}$/),
    ownership: fc.constantFrom<RolloutOwnership>("owner_reference", "pod_name_prefix", "unowned"),
    trigger: fc.constantFrom(...TRIGGERS),
    uid: fc.uuid(),
    base: baseSeconds,
    ownerRevision: fc.integer({ min: 3, max: 10 }),
    ownerCause: fc.option(fc.constantFrom(...OWNER_CAUSES), { nil: null, freq: 6 }),
    decoySpecs: fc.array(
      fc.record({
        offset: fc.integer({ min: -3600, max: 3600 }),
        revision: fc.integer({ min: 1, max: 15 }),
        cause: fc.option(fc.constantFrom(...DECOY_CAUSES), { nil: null }),
        failureOffset: fc.integer({ min: 1, max: 600 }),
        asStatus: fc.boolean(),
      }),
      { minLength: 3, maxLength: 3 },
    ),
    boundary: fc.subarray(BOUNDARY_OFFSETS, { minLength: 1 }),
    boundaryAsStatus: fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }),
    supporting: fc.integer({ min: 1, max: 599 }),
  })
  .map((r): RolloutScenario => {
    const ownerName = `${r.app}-${r.hash}`;
    const owner: RolloutReplicaSet = {
      name: ownerName,
      revision: r.ownerRevision,
      changeCause: r.ownerCause,
      creationTimestamp: isoAt(r.base),
    };
    // An unowned scenario needs at least one listed ReplicaSet, so it always has a decoy.
    const hashes = r.ownership === "unowned" && r.decoyHashes.length === 0 ? ["abc1234"] : r.decoyHashes;
    const decoys = hashes.map((h, i): RolloutReplicaSet => {
      const spec = r.decoySpecs[i]!;
      return {
        name: `${r.app}-${h}`,
        revision: spec.revision,
        changeCause: spec.cause,
        creationTimestamp: isoAt(r.base + spec.offset),
      };
    });

    const warningEvents: string[] = [];
    const containerStatuses: string[] = [];
    const addFailure = (seconds: number, asStatus: boolean, i: number) => {
      if (asStatus) containerStatuses.push(terminatedStatusContent(seconds));
      else warningEvents.push(forcedEventContent("other_warning", seconds, { container: "worker", count: 1 + (i % 3) }));
    };
    // Boundary offsets use fixed slots so each offset keeps its own event/status choice.
    BOUNDARY_OFFSETS.forEach((o, i) => {
      if (r.boundary.includes(o)) addFailure(r.base + o, r.boundaryAsStatus[i]!, i);
    });
    addFailure(r.base + r.supporting, false, 0);
    decoys.forEach((d, i) => {
      const spec = r.decoySpecs[i]!;
      addFailure(Date.parse(d.creationTimestamp) / SECOND_MS + spec.failureOffset, spec.asStatus, i);
    });

    const listed = (r.ownership === "unowned" ? decoys : [owner, ...decoys]).sort((a, b) =>
      a.creationTimestamp === b.creationTimestamp
        ? a.name.localeCompare(b.name)
        : b.creationTimestamp.localeCompare(a.creationTimestamp),
    );
    const rollout = JSON.stringify({ deployment: r.app, replicaSets: listed }, null, 2);

    const ownerReferences =
      r.ownership === "pod_name_prefix" ? [] : [{ apiVersion: "apps/v1", kind: "ReplicaSet", name: ownerName, uid: r.uid }];
    return {
      rollout,
      warningEvents,
      containerStatuses,
      releaseSeconds: owner.changeCause === null ? null : r.base,
      owner,
      decoys,
      ownership: r.ownership,
      podName: `${ownerName}-${r.podId}`,
      ownerReferences,
      trigger: r.ownership === "pod_name_prefix" ? "pod_deleted" : r.trigger,
    };
  });


/** Raw `rollout` content only. */
export const rolloutContentArb: fc.Arbitrary<string> = rolloutScenarioArb.map((s) => s.rollout);

/** Raw `node_condition` content with MemoryPressure `True` or `False`. */
export const nodeConditionContentArb: fc.Arbitrary<string> = fc
  .record({
    node: fc.constantFrom("spectral-evidence-control-plane", "node-a", "node-b"),
    memoryPressure: fc.boolean(),
    at: baseSeconds,
  })
  .map(({ node, memoryPressure, at }) => {
    const cond = (type: string, status: string, reason: string, message: string) => ({
      type,
      status,
      reason,
      message,
      lastTransitionTime: isoAt(at),
    });
    return JSON.stringify(
      {
        node,
        conditions: [
          memoryPressure
            ? cond("MemoryPressure", "True", "KubeletHasInsufficientMemory", "kubelet has insufficient memory available")
            : cond("MemoryPressure", "False", "KubeletHasSufficientMemory", "kubelet has sufficient memory available"),
          cond("DiskPressure", "False", "KubeletHasNoDiskPressure", "kubelet has no disk pressure"),
          cond("PIDPressure", "False", "KubeletHasSufficientPID", "kubelet has sufficient PID available"),
          cond("Ready", "True", "KubeletReady", "kubelet is posting ready status"),
        ],
      },
      null,
      2,
    );
  });

export type ForcedItem = Pick<EvidenceItem, "kind" | "timing" | "content">;

type ForcedGroup = { items: ForcedItem[]; scenario: RolloutScenario | undefined };

/** The `rollout` item, then the scenario's Warning events and terminated container statuses. */
function scenarioItems(scenario: RolloutScenario, timing: EvidenceItem["timing"]): ForcedItem[] {
  return [
    { kind: "rollout", timing, content: scenario.rollout },
    ...scenario.warningEvents.map((content): ForcedItem => ({ kind: "event", timing, content })),
    ...scenario.containerStatuses.map((content): ForcedItem => ({ kind: "container_status", timing, content })),
  ];
}

const forcedGroupArb: fc.Arbitrary<ForcedGroup> = fc
  .record({
    timing: fc.constantFrom(...TIMINGS),
    status: containerStatusContentArb,
    event: forcedEventContentArb,
    current: logContentArb,
    previous: logContentArb,
    node: nodeConditionContentArb,
    scenario: rolloutScenarioArb,
    pick: fc.uniqueArray(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 6 }),
  })
  .map((r) => {
    const items: ForcedItem[] = [];
    const t = r.timing;
    let scenario: RolloutScenario | undefined;
    for (const p of r.pick) {
      if (p === 0) items.push({ kind: "container_status", timing: t, content: r.status });
      else if (p === 1) items.push({ kind: "event", timing: t, content: r.event });
      else if (p === 2) items.push({ kind: "current_logs", timing: t, content: r.current });
      else if (p === 3) items.push({ kind: "previous_logs", timing: t, content: r.previous });
      else if (p === 4) items.push({ kind: "node_condition", timing: t, content: r.node });
      else {
        scenario = r.scenario;
        items.push(...scenarioItems(r.scenario, t));
      }
    }
    return { items, scenario };
  });

/** A group of forced items: one of each single-item case, or a rollout scenario with its failure items. */
export const forcedItemsArb: fc.Arbitrary<ForcedItem[]> = forcedGroupArb.map((g) => g.items);

/** Append items under fresh IDs and recompute the manifest. */
function appendItems(bundle: EvidenceBundle, forced: ForcedItem[]): EvidenceBundle {
  const used = new Set(bundle.evidence.map((e) => e.id));
  let next = 0;
  const freshId = (): string => {
    while (used.has(`E${String(next).padStart(3, "0")}`)) next++;
    const id = `E${String(next).padStart(3, "0")}`;
    used.add(id);
    return id;
  };
  const added: EvidenceItem[] = forced.map((f) => ({
    id: freshId(),
    kind: f.kind,
    source: "forced",
    capturedAt: bundle.collectedAt,
    timing: f.timing,
    content: f.content,
  }));
  const evidence = [...bundle.evidence, ...added];
  return {
    ...bundle,
    evidence,
    manifest: {
      algorithm: "sha256",
      entries: evidence.map((e) => ({ evidenceId: e.id, sha256: hashContent(e.content) })),
    },
  };
}

/** Set the pod name, owner references and trigger a scenario needs, keeping the image-pull rule satisfied. */
function applyOwnership(bundle: EvidenceBundle, scenario: RolloutScenario): EvidenceBundle {
  const missing = [...bundle.missingEvidence];
  if (scenario.trigger === "image_pull_failure") {
    for (const kind of IMAGE_PULL_KINDS) {
      if (!bundle.evidence.some((e) => e.kind === kind) && !missing.some((m) => m.kind === kind)) {
        missing.push({ kind, reason: "Container never started" });
      }
    }
  }
  return {
    ...bundle,
    trigger: scenario.trigger,
    pod: { ...bundle.pod, name: scenario.podName, ownerReferences: scenario.ownerReferences },
    missingEvidence: missing,
  };
}

/**
 * Add a rollout scenario to a valid bundle: the `rollout` item and its failure items under fresh IDs,
 * and the pod name, owner references and trigger that give the scenario's ownership.
 */
export function withRolloutScenario(bundle: EvidenceBundle, scenario: RolloutScenario): EvidenceBundle {
  return applyOwnership(appendItems(bundle, scenarioItems(scenario, "unknown")), scenario);
}

/**
 * A valid bundle (from `validBundleArb`) with forced-content items appended under fresh IDs.
 * The manifest is recomputed. When the items include a rollout scenario, the pod name, owner
 * references and trigger follow that scenario. The bundle stays valid.
 */
export function forcedBundleArb(opts: { minEvidence?: number; maxEvidence?: number } = {}): fc.Arbitrary<EvidenceBundle> {
  return fc.tuple(validBundleArb(opts), forcedGroupArb).map(([bundle, group]) => {
    const withItems = appendItems(bundle, group.items);
    return group.scenario === undefined ? withItems : applyOwnership(withItems, group.scenario);
  });
}

// ---- one-character tampering ----

const POOL = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 \n\"{}éß漢👻"];

export type Tamper = { op: "replace" | "insert" | "delete"; at: number; pick: number };

export const tamperArb: fc.Arbitrary<Tamper> = fc.record({
  op: fc.constantFrom("replace", "insert", "delete"),
  at: fc.nat(),
  pick: fc.nat(POOL.length - 1),
});

/** Change `content` by exactly one code point. The result always differs from the input. */
export function tamper(content: string, t: Tamper): string {
  const chars = [...content];
  if (chars.length === 0 || t.op === "insert") {
    chars.splice(chars.length === 0 ? 0 : t.at % (chars.length + 1), 0, POOL[t.pick]!);
  } else if (t.op === "delete") {
    chars.splice(t.at % chars.length, 1);
  } else {
    const i = t.at % chars.length;
    let next = POOL[t.pick]!;
    if (next === chars[i]) next = POOL[(t.pick + 1) % POOL.length]!;
    chars[i] = next;
  }
  return chars.join("");
}

// ---- structural mutation of arbitrary JSON ----

type Container = Record<string, unknown> | unknown[];

function containers(root: unknown): { parent: Container; key: string }[] {
  const out: { parent: Container; key: string }[] = [];
  const walk = (node: unknown) => {
    if (node === null || typeof node !== "object") return;
    const parent = node as Container;
    for (const key of Object.keys(parent)) {
      out.push({ parent, key });
      walk((parent as Record<string, unknown>)[key]);
    }
  };
  walk(root);
  return out;
}

/** Take a valid bundle as JSON, then delete one node or replace it with arbitrary JSON. */
export const mutatedBundleArb: fc.Arbitrary<unknown> = fc
  .tuple(validBundleArb({ minEvidence: 1 }), fc.nat(), fc.boolean(), fc.jsonValue())
  .map(([bundle, pick, remove, replacement]) => {
    const json = JSON.parse(JSON.stringify(bundle)) as Container;
    const spots = containers(json);
    const spot = spots[pick % spots.length]!;
    if (remove) {
      if (Array.isArray(spot.parent)) spot.parent.splice(Number(spot.key), 1);
      else delete spot.parent[spot.key];
    } else {
      (spot.parent as Record<string, unknown>)[spot.key] = replacement;
    }
    return json;
  });
