import type { EvidenceItem, MissingEvidence } from "@spectral/schema";
import { KubeApiError, type KubeClient, type V1Pod } from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

type LogKind = "current_logs" | "previous_logs";

function reasonOf(err: unknown): string {
  if (err instanceof KubeApiError) return err.reason;
  const reason = (err as { reason?: unknown } | null)?.reason;
  if (typeof reason === "string" && reason !== "") return reason;
  if (err instanceof Error && err.message !== "") return err.message;
  return "unknown error";
}

/**
 * Requests current and previous logs for every container (including init containers) of the pod.
 * A failure for one request never stops the others. Timing is "unknown" here; the orchestrator
 * assigns the real value.
 */
export async function captureLogs(
  client: KubeClient,
  namespace: string,
  pod: V1Pod,
  tailLines: number,
): Promise<CaptureResult> {
  const podName = pod.metadata?.name ?? "unknown";
  const names = [
    ...(pod.spec?.containers ?? []),
    ...(pod.spec?.initContainers ?? []),
  ].map((c) => c.name);
  const capturedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  const evidence: Omit<EvidenceItem, "id">[] = [];
  const missing: MissingEvidence[] = [];

  for (const name of names) {
    for (const previous of [false, true]) {
      const kind: LogKind = previous ? "previous_logs" : "current_logs";
      try {
        const body = await client.getPodLog(namespace, podName, name, { previous, tailLines });
        if (body.length === 0) {
          missing.push({ kind, reason: `container ${name} produced no output` });
        } else {
          evidence.push({
            kind,
            source: `pods/${podName}/log container=${name}${previous ? " previous=true" : ""}`,
            capturedAt,
            timing: "unknown",
            content: body,
          });
        }
      } catch (err) {
        missing.push({
          kind,
          reason: `logs unavailable for container ${name}: ${reasonOf(err)}`,
        });
      }
    }
  }

  return { evidence, missing };
}
