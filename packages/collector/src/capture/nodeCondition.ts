import type { EvidenceItem, MissingEvidence } from "@spectral/schema";
import { KubeApiError, isPodNotFound, type KubeClient, type PodNotFound, type V1Pod } from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

function reasonOf(err: unknown): string {
  if (err instanceof KubeApiError) return err.reason;
  const reason = (err as { reason?: unknown } | null)?.reason;
  if (typeof reason === "string" && reason !== "") return reason;
  if (err instanceof Error && err.message !== "") return err.message;
  return "unknown error";
}

function toIso(value: Date | string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d+Z$/, "Z");
}

/**
 * Captures one node_condition item for the node the pod is scheduled on.
 * Missing_Evidence when the pod is gone, unscheduled, or the node read fails.
 * Timing is "unknown" here; the orchestrator assigns the real value.
 */
export async function captureNodeCondition(
  client: KubeClient,
  pod: V1Pod | PodNotFound,
  capturedAt: Date = new Date(),
): Promise<CaptureResult> {
  const missing = (reason: string): CaptureResult => ({
    evidence: [],
    missing: [{ kind: "node_condition", reason } satisfies MissingEvidence],
  });

  if (isPodNotFound(pod)) {
    return missing("the pod no longer exists, so its node is unknown");
  }
  const nodeName = pod.spec?.nodeName;
  if (nodeName === undefined || nodeName === "") {
    return missing("the pod is not scheduled to a node");
  }

  let node;
  try {
    node = await client.getNode(nodeName);
  } catch (err) {
    return missing(`reading node ${nodeName} failed: ${reasonOf(err)}`);
  }

  const content = {
    node: nodeName,
    conditions: (node.status?.conditions ?? []).map((c) => ({
      type: c.type,
      status: c.status,
      reason: c.reason ?? null,
      message: c.message ?? null,
      lastTransitionTime: toIso(c.lastTransitionTime),
    })),
  };
  const item: Omit<EvidenceItem, "id"> = {
    kind: "node_condition",
    source: `nodes/${nodeName} status.conditions`,
    capturedAt: toIso(capturedAt) ?? "1970-01-01T00:00:00Z",
    timing: "unknown",
    content: JSON.stringify(content, null, 2),
  };
  return { evidence: [item], missing: [] };
}
