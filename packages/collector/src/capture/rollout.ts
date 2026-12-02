import type { EvidenceItem, MissingEvidence } from "@spectral/schema";
import {
  KubeApiError,
  isPodNotFound,
  type KubeClient,
  type PodNotFound,
  type V1Deployment,
  type V1Pod,
  type V1ReplicaSet,
} from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

const REVISION_ANNOTATION = "deployment.kubernetes.io/revision";
const CHANGE_CAUSE_ANNOTATION = "kubernetes.io/change-cause";

interface RolloutEntry {
  name: string;
  revision: number | null;
  changeCause: string | null;
  creationTimestamp: string | null;
}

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

function parseRevision(value: string | undefined): number | null {
  if (value === undefined || !/^\d+$/.test(value.trim())) return null;
  return Number(value.trim());
}

function toEntry(rs: V1ReplicaSet): RolloutEntry {
  const annotations = rs.metadata?.annotations ?? {};
  const created = rs.metadata?.creationTimestamp;
  return {
    name: rs.metadata?.name ?? "unknown",
    revision: parseRevision(annotations[REVISION_ANNOTATION]),
    changeCause: annotations[CHANGE_CAUSE_ANNOTATION] ?? null,
    creationTimestamp: created === undefined ? null : toIso(created),
  };
}

/** Newest revision first (numeric). Entries without a revision sort last; ties break on name. */
function compareEntries(a: RolloutEntry, b: RolloutEntry): number {
  if (a.revision !== b.revision) {
    if (a.revision === null) return 1;
    if (b.revision === null) return -1;
    return b.revision - a.revision;
  }
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function missing(reason: string): CaptureResult {
  return { evidence: [], missing: [{ kind: "rollout", reason } as MissingEvidence] };
}

function controllerOf(pod: V1Pod | V1ReplicaSet) {
  return (pod.metadata?.ownerReferences ?? []).find((o) => o.controller === true);
}

/**
 * Captures one rollout item: the ReplicaSets owned by the Deployment that controls the pod
 * (Pod -> ReplicaSet -> Deployment), or by `deploymentName` when the pod is gone or the chain
 * cannot be followed. Timing is "unknown" here; the orchestrator assigns the real value.
 */
export async function captureRollout(
  client: KubeClient,
  namespace: string,
  pod: V1Pod | PodNotFound,
  deploymentName: string | undefined,
  capturedAt: Date = new Date(),
): Promise<CaptureResult> {
  let resolvedName: string | undefined;

  if (isPodNotFound(pod)) {
    if (deploymentName === undefined) {
      return missing("no Deployment specified and pod no longer exists");
    }
    resolvedName = deploymentName;
  } else {
    const podName = pod.metadata?.name ?? "unknown";
    const owner = controllerOf(pod);
    if (owner === undefined) {
      if (deploymentName === undefined) {
        return missing(`pod ${podName} has no controller owner, so no Deployment can be resolved`);
      }
      resolvedName = deploymentName;
    } else if (owner.kind !== "ReplicaSet") {
      if (deploymentName === undefined) {
        return missing(
          `pod ${podName} is controlled by ${owner.kind} ${owner.name}, not a ReplicaSet, so no Deployment can be resolved`,
        );
      }
      resolvedName = deploymentName;
    } else {
      let rs: V1ReplicaSet;
      try {
        rs = await client.getReplicaSet(namespace, owner.name);
      } catch (err) {
        return missing(`could not read ReplicaSet ${owner.name}: ${reasonOf(err)}`);
      }
      const rsOwner = controllerOf(rs);
      if (rsOwner === undefined || rsOwner.kind !== "Deployment") {
        if (deploymentName === undefined) {
          return missing(`ReplicaSet ${owner.name} has no controller owner of kind Deployment`);
        }
        resolvedName = deploymentName;
      } else {
        resolvedName = rsOwner.name;
      }
    }
  }

  let deployment: V1Deployment;
  try {
    deployment = await client.getDeployment(namespace, resolvedName);
  } catch (err) {
    return missing(`could not read Deployment ${resolvedName}: ${reasonOf(err)}`);
  }

  const uid = deployment.metadata?.uid;
  if (uid === undefined || uid === "") {
    return missing(`Deployment ${resolvedName} has no uid, so its ReplicaSets cannot be listed`);
  }

  let replicaSets: V1ReplicaSet[];
  try {
    replicaSets = await client.listReplicaSetsOwnedBy(namespace, uid);
  } catch (err) {
    return missing(`could not list ReplicaSets owned by Deployment ${resolvedName}: ${reasonOf(err)}`);
  }

  const content = {
    deployment: resolvedName,
    replicaSets: replicaSets.map(toEntry).sort(compareEntries),
  };
  const item: Omit<EvidenceItem, "id"> = {
    kind: "rollout",
    source: `deployments/${resolvedName} replicasets`,
    capturedAt: toIso(capturedAt),
    timing: "unknown",
    content: JSON.stringify(content, null, 2),
  };
  return { evidence: [item], missing: [] };
}
