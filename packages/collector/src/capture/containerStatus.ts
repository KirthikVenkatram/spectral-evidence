import type { EvidenceItem, MissingEvidence } from "@spectral/schema";
import type { V1Pod } from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

type ContainerStatusLike = NonNullable<NonNullable<V1Pod["status"]>["containerStatuses"]>[number];
type StateLike = ContainerStatusLike["state"];

/** Absolute ISO 8601 UTC timestamp without fractional seconds, or null when absent or invalid. */
function toIso(value: Date | string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d+Z$/, "Z");
}

function describeState(state: StateLike): Record<string, unknown> | null {
  if (!state) return null;
  if (state.terminated) {
    const t = state.terminated;
    return {
      terminated: {
        exitCode: t.exitCode,
        reason: t.reason ?? null,
        startedAt: toIso(t.startedAt),
        finishedAt: toIso(t.finishedAt),
      },
    };
  }
  if (state.waiting) {
    return {
      waiting: { reason: state.waiting.reason ?? null, message: state.waiting.message ?? null },
    };
  }
  if (state.running) {
    return { running: { startedAt: toIso(state.running.startedAt) } };
  }
  return null;
}

function buildContent(status: ContainerStatusLike): string {
  const state = describeState(status.state);
  const lastState = describeState(status.lastState);
  const content: Record<string, unknown> = {
    name: status.name,
    state,
    lastState,
    restartCount: status.restartCount,
  };
  // Never started: no current or previous termination exists. Say so explicitly.
  const terminatedNow = state !== null && "terminated" in state;
  const terminatedBefore = lastState !== null && "terminated" in lastState;
  if (!terminatedNow && !terminatedBefore) {
    content.termination = "no termination exists for this container";
  }
  return JSON.stringify(content, null, 2);
}

/**
 * Maps the pod's container (or init container) statuses to evidence.
 * Containers declared in the spec with no reported status become Missing_Evidence.
 * Timing is "unknown" here; the orchestrator assigns the real value.
 */
export function captureContainerStatuses(
  pod: V1Pod,
  initContainers: boolean,
  capturedAt: Date = new Date(),
): CaptureResult {
  const podName = pod.metadata?.name ?? "unknown";
  const specs = (initContainers ? pod.spec?.initContainers : pod.spec?.containers) ?? [];
  const statuses =
    (initContainers ? pod.status?.initContainerStatuses : pod.status?.containerStatuses) ?? [];
  const field = initContainers ? "initContainerStatuses" : "containerStatuses";
  const stamp = toIso(capturedAt) ?? "1970-01-01T00:00:00Z";

  const evidence: Omit<EvidenceItem, "id">[] = [];
  const missing: MissingEvidence[] = [];

  for (const status of statuses) {
    evidence.push({
      kind: "container_status",
      source: `pods/${podName} status.${field}[${status.name}]`,
      capturedAt: stamp,
      timing: "unknown",
      content: buildContent(status),
    });
  }

  const reported = new Set(statuses.map((s) => s.name));
  for (const spec of specs) {
    if (reported.has(spec.name)) continue;
    const label = initContainers ? "init container" : "container";
    missing.push({
      kind: "container_status",
      reason: `no status was reported for ${label} ${spec.name}`,
    });
  }

  return { evidence, missing };
}
