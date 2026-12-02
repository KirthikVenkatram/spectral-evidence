import { randomUUID } from "node:crypto";
import {
  SCHEMA_VERSION,
  parseBundle,
  verifyManifest,
  type EvidenceBundle,
  type EvidenceItem,
  type EvidenceKind,
  type MissingEvidence,
  type PodInfo,
} from "@spectral/schema";
import { buildBundle } from "./assemble.js";
import { captureContainerStatuses } from "./capture/containerStatus.js";
import { captureEvents } from "./capture/events.js";
import { captureLogs } from "./capture/logs.js";
import { captureNeighborPods } from "./capture/neighborPods.js";
import { captureNodeCondition } from "./capture/nodeCondition.js";
import { capturePodSpec } from "./capture/podSpec.js";
import { captureRollout } from "./capture/rollout.js";
import type { CaptureResult } from "./capture/types.js";
import {
  ClusterUnreachableError,
  KubeApiError,
  isPodNotFound,
  type CoreV1Event,
  type KubeClient,
  type PodNotFound,
  type V1Pod,
} from "./kubeClient.js";
import type { CliOptions } from "./options.js";
import { selectTrigger, timingFor } from "./trigger.js";

export type { CliOptions } from "./options.js";

export type CollectionResult =
  | { ok: true; bundle: EvidenceBundle; redactedCount: number }
  | { ok: false; step: string; message: string; issues?: string[] };

const POD_GONE = "pod no longer exists";

function reasonOf(err: unknown): string {
  if (err instanceof KubeApiError || err instanceof ClusterUnreachableError) return err.reason;
  const reason = (err as { reason?: unknown } | null)?.reason;
  if (typeof reason === "string" && reason !== "") return reason;
  if (err instanceof Error && err.message !== "") return err.message;
  return "unknown error";
}

function isoNow(): string {
  return new Date().toISOString().replace(/\.\d+Z$/, "Z");
}

function toMillis(value: Date | string | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const t = (value instanceof Date ? value : new Date(value)).getTime();
  return Number.isNaN(t) ? null : t;
}

/** uid of the earliest matching event for a deleted pod, or "unknown". */
function uidFromEvents(events: CoreV1Event[], podName: string): string {
  let best: { t: number; name: string; uid: string } | undefined;
  for (const e of events) {
    const obj = e.involvedObject;
    if (obj?.kind !== "Pod" || obj.name !== podName) continue;
    const uid = obj.uid;
    if (uid === undefined || uid === "") continue;
    const times = [e.firstTimestamp, e.lastTimestamp, e.eventTime, e.metadata?.creationTimestamp]
      .map(toMillis)
      .filter((t): t is number => t !== null);
    const t = times.length > 0 ? Math.min(...times) : Number.POSITIVE_INFINITY;
    const name = e.metadata?.name ?? "";
    if (best === undefined || t < best.t || (t === best.t && name < best.name)) best = { t, name, uid };
  }
  return best?.uid ?? "unknown";
}

type Status = NonNullable<NonNullable<V1Pod["status"]>["containerStatuses"]>[number];

function allStatuses(pod: V1Pod): Status[] {
  return [...(pod.status?.containerStatuses ?? []), ...(pod.status?.initContainerStatuses ?? [])];
}

function podInfoOf(pod: V1Pod): PodInfo {
  return {
    name: pod.metadata?.name ?? "unknown",
    uid: pod.metadata?.uid ?? "unknown",
    node: pod.spec?.nodeName ? pod.spec.nodeName : null,
    labels: { ...(pod.metadata?.labels ?? {}) },
    ownerReferences: (pod.metadata?.ownerReferences ?? []).map((o) => ({
      apiVersion: o.apiVersion,
      kind: o.kind,
      name: o.name,
      uid: o.uid,
    })),
  };
}

/**
 * Runs one capturer. A thrown error is recorded as MissingEvidence for each of `kinds`
 * with the API reason (redacted later by buildBundle) and collection continues.
 */
async function guarded(
  kinds: EvidenceKind[],
  label: string,
  fn: () => CaptureResult | Promise<CaptureResult>,
): Promise<CaptureResult> {
  try {
    return await fn();
  } catch (err) {
    const reason = `${label} failed: ${reasonOf(err)}`;
    return { evidence: [], missing: kinds.map((kind) => ({ kind, reason }) as MissingEvidence) };
  }
}

function podGone(kinds: EvidenceKind[]): CaptureResult {
  return { evidence: [], missing: kinds.map((kind) => ({ kind, reason: POD_GONE }) as MissingEvidence) };
}

export async function runCollection(opts: CliOptions, client: KubeClient): Promise<CollectionResult> {
  // 1. Resolve the pod.
  let pod: V1Pod | PodNotFound;
  try {
    pod = await client.getPod(opts.namespace, opts.pod);
  } catch (err) {
    if (err instanceof ClusterUnreachableError) {
      return { ok: false, step: "read pod", message: `Kubernetes API unreachable or rejected authentication: ${err.reason}` };
    }
    return { ok: false, step: "read pod", message: `could not read pod ${opts.pod}: ${reasonOf(err)}` };
  }
  const live: V1Pod | null = isPodNotFound(pod) ? null : pod;

  // Events are listed once; the capturer and the deleted-pod uid lookup share the result.
  let eventsPromise: Promise<CoreV1Event[]> | undefined;
  const cached: KubeClient = {
    ...client,
    listEvents: (ns) => (eventsPromise ??= client.listEvents(ns)),
  };

  // 2. Trigger.
  const statuses = live === null ? [] : allStatuses(live);
  const terminationObserved = statuses.some((s) => s.state?.terminated || s.lastState?.terminated);
  const trigger = selectTrigger({
    podExists: live !== null,
    hasImagePullWaiting: statuses.some((s) => {
      const r = s.state?.waiting?.reason;
      return r === "ErrImagePull" || r === "ImagePullBackOff";
    }),
    hasLastStateTerminated: statuses.some((s) => s.lastState?.terminated),
    podPhaseFailed: live?.status?.phase === "Failed",
  });
  if (trigger === null) {
    return { ok: false, step: "select trigger", message: "pod shows no failure condition; no Bundle was written" };
  }

  // 3. Capture, in a fixed order.
  const parts: CaptureResult[] = [];
  let podInfo: PodInfo;

  if (live !== null) {
    podInfo = podInfoOf(live);
    parts.push(
      await guarded(["container_status"], "container status capture", () => {
        const main = captureContainerStatuses(live, false);
        const init = captureContainerStatuses(live, true);
        return {
          evidence: [...main.evidence, ...init.evidence],
          missing: [...main.missing, ...init.missing],
        };
      }),
    );
    const logs = await guarded(["current_logs", "previous_logs"], "log capture", () =>
      captureLogs(cached, opts.namespace, live, opts.logTail),
    );
    // Current logs before previous logs.
    parts.push({
      evidence: [
        ...logs.evidence.filter((e) => e.kind === "current_logs"),
        ...logs.evidence.filter((e) => e.kind === "previous_logs"),
      ],
      missing: logs.missing,
    });
  } else {
    podInfo = { name: opts.pod, uid: "unknown", node: null, labels: {}, ownerReferences: [] };
    parts.push(podGone(["container_status", "current_logs", "previous_logs"]));
  }

  parts.push(
    await guarded(["event"], "event capture", () => captureEvents(cached, opts.namespace, pod, opts.pod)),
  );

  if (live === null) {
    try {
      podInfo = { ...podInfo, uid: uidFromEvents(await cached.listEvents(opts.namespace), opts.pod) };
    } catch {
      // The event capturer already recorded the failure.
    }
    parts.push(podGone(["pod_spec"]));
  } else {
    parts.push(await guarded(["pod_spec"], "pod spec capture", () => capturePodSpec(live)));
  }

  parts.push(
    await guarded(["rollout"], "rollout capture", () =>
      captureRollout(cached, opts.namespace, pod, opts.deployment),
    ),
  );

  parts.push(
    live !== null
      ? await guarded(["node_condition"], "node condition capture", () => captureNodeCondition(cached, live))
      : podGone(["node_condition"]),
  );

  parts.push(
    await guarded(["neighbor_pod"], "neighbor pod capture", () =>
      captureNeighborPods(cached, opts.namespace, opts.pod),
    ),
  );

  // 4. Combine, apply timing.
  const timing = timingFor(terminationObserved);
  const rawEvidence: Omit<EvidenceItem, "id">[] = parts
    .flatMap((p) => p.evidence)
    .map((e) => ({ ...e, timing }));
  let missingEvidence: MissingEvidence[] = parts.flatMap((p) => p.missing);

  // Image pull failure: each required kind is captured or recorded missing, never both.
  if (trigger === "image_pull_failure") {
    for (const kind of ["container_status", "previous_logs", "current_logs"] as const) {
      const captured = rawEvidence.some((e) => e.kind === kind);
      if (captured) {
        missingEvidence = missingEvidence.filter((m) => m.kind !== kind);
      } else if (!missingEvidence.some((m) => m.kind === kind)) {
        missingEvidence.push({ kind, reason: `no ${kind} could be captured for pod ${opts.pod}` });
      }
    }
  }

  // 5. Assemble and validate. buildBundle redacts evidence and missing-evidence reasons
  //    and counts every replacement.
  let built;
  try {
    built = buildBundle({
      schemaVersion: SCHEMA_VERSION,
      bundleId: randomUUID(),
      collectedAt: isoNow(),
      cluster: opts.context,
      namespace: opts.namespace,
      pod: podInfo,
      trigger,
      rawEvidence,
      missingEvidence,
    });
  } catch (err) {
    return { ok: false, step: "assemble bundle", message: err instanceof Error ? err.message : "bundle assembly failed" };
  }

  const parsed = parseBundle(built.bundle);
  if (!parsed.success) {
    const issues = parsed.issues.map((i) => (i.path === "" ? i.message : `${i.path}: ${i.message}`));
    return { ok: false, step: "validate bundle", message: `bundle failed validation: ${issues.join("; ")}`, issues };
  }
  const verified = verifyManifest(parsed.data);
  if (!verified.ok) {
    const issues = verified.mismatches.map((m) => `${m.evidenceId}: ${m.reason}`);
    return { ok: false, step: "verify manifest", message: `manifest verification failed: ${issues.join("; ")}`, issues };
  }

  return { ok: true, bundle: parsed.data, redactedCount: built.redactedCount };
}
