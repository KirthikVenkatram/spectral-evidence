import type { EvidenceItem } from "@spectral/schema";
import { KubeApiError, type KubeClient, type V1Pod } from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

function reasonOf(err: unknown): string {
  if (err instanceof KubeApiError) return err.reason;
  const reason = (err as { reason?: unknown } | null)?.reason;
  if (typeof reason === "string" && reason !== "") return reason;
  if (err instanceof Error && err.message !== "") return err.message;
  return "unknown error";
}

function toIso(value: Date | string | undefined | null): string {
  const d = value instanceof Date ? value : new Date(value ?? NaN);
  if (Number.isNaN(d.getTime())) return "1970-01-01T00:00:00Z";
  return d.toISOString().replace(/\.\d+Z$/, "Z");
}

type ContainerStatusLike = NonNullable<NonNullable<V1Pod["status"]>["containerStatuses"]>[number];

/** Current waiting or terminated reason, or null when running or unreported. */
function currentReason(status: ContainerStatusLike): string | null {
  const state = status.state;
  if (state?.waiting) return state.waiting.reason ?? null;
  if (state?.terminated) return state.terminated.reason ?? null;
  return null;
}

/**
 * Captures one neighbor_pod item per other pod in the namespace.
 * Missing_Evidence when there are no neighbors or the list fails.
 * Timing is "unknown" here; the orchestrator assigns the real value.
 */
export async function captureNeighborPods(
  client: KubeClient,
  namespace: string,
  podName: string,
  capturedAt: Date = new Date(),
): Promise<CaptureResult> {
  let pods: V1Pod[];
  try {
    pods = await client.listPods(namespace);
  } catch (err) {
    return {
      evidence: [],
      missing: [{ kind: "neighbor_pod", reason: `listing pods in ${namespace} failed: ${reasonOf(err)}` }],
    };
  }

  const neighbors = pods.filter((p) => p.metadata?.name !== podName);
  if (neighbors.length === 0) {
    return {
      evidence: [],
      missing: [{ kind: "neighbor_pod", reason: `no neighbor pods exist in namespace ${namespace}` }],
    };
  }

  const stamp = toIso(capturedAt);
  const evidence: Omit<EvidenceItem, "id">[] = neighbors.map((p) => {
    const name = p.metadata?.name ?? "unknown";
    const content = {
      name,
      phase: p.status?.phase ?? null,
      containers: (p.status?.containerStatuses ?? []).map((s) => ({
        name: s.name,
        ready: s.ready,
        restartCount: s.restartCount,
        reason: currentReason(s),
      })),
    };
    return {
      kind: "neighbor_pod",
      source: `pods/${name} status`,
      capturedAt: stamp,
      timing: "unknown",
      content: JSON.stringify(content, null, 2),
    };
  });
  return { evidence, missing: [] };
}
