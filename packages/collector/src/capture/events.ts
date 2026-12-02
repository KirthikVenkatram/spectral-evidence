import { EventContent } from "@spectral/schema";
import type { EvidenceItem, MissingEvidence } from "@spectral/schema";
import type { CoreV1Event, KubeClient, PodNotFound, V1Pod } from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

/** Absolute ISO 8601 UTC timestamp without fractional seconds, or null when absent or invalid. */
function toIso(value: Date | string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d+Z$/, "Z");
}

function podExists(pod: V1Pod | PodNotFound): pod is V1Pod {
  return !("notFound" in pod && pod.notFound === true);
}

function matches(event: CoreV1Event, pod: V1Pod | PodNotFound, podName: string): boolean {
  const obj = event.involvedObject;
  if (podExists(pod)) {
    const uid = pod.metadata?.uid;
    return uid !== undefined && uid !== "" && obj?.uid === uid;
  }
  return obj?.kind === "Pod" && obj?.name === podName;
}

interface Shaped {
  name: string;
  content: EventContent;
  earliest: number;
}

function shape(event: CoreV1Event): Shaped | null {
  const name = event.metadata?.name ?? "unknown";
  let firstTimestamp = toIso(event.firstTimestamp);
  const lastTimestamp = toIso(event.lastTimestamp);
  const eventTime = toIso(event.eventTime);
  if (firstTimestamp === null && lastTimestamp === null && eventTime === null) {
    firstTimestamp = toIso(event.metadata?.creationTimestamp);
  }
  const candidate = {
    type: event.type ?? "",
    reason: event.reason ?? "",
    message: event.message ?? "",
    count: event.count ?? null,
    firstTimestamp,
    lastTimestamp,
    eventTime,
  };
  const parsed = EventContent.safeParse(candidate);
  if (!parsed.success) return null;
  const times = [firstTimestamp, lastTimestamp, eventTime]
    .filter((t): t is string => t !== null)
    .map((t) => Date.parse(t));
  return { name, content: parsed.data, earliest: Math.min(...times) };
}

/**
 * Captures events about the pod. Matches by involvedObject.uid when the pod exists,
 * otherwise by involvedObject.name and kind "Pod". Content is unredacted JSON; the
 * assembler redacts it later. Timing is "unknown"; the orchestrator assigns the real value.
 */
export async function captureEvents(
  client: KubeClient,
  namespace: string,
  pod: V1Pod | PodNotFound,
  podName: string,
  capturedAt: Date = new Date(),
): Promise<CaptureResult> {
  const all = await client.listEvents(namespace);
  const matching = all.filter((e) => matches(e, pod, podName));
  const stamp = toIso(capturedAt) ?? "1970-01-01T00:00:00Z";

  const evidence: Omit<EvidenceItem, "id">[] = [];
  const missing: MissingEvidence[] = [];

  if (matching.length === 0) {
    missing.push({ kind: "event", reason: `no events were found for pod ${podName} in namespace ${namespace}` });
    return { evidence, missing };
  }

  const shaped: Shaped[] = [];
  for (const event of matching) {
    const s = shape(event);
    if (s === null) {
      missing.push({
        kind: "event",
        reason: `event ${event.metadata?.name ?? "unknown"} was omitted: no timestamp was available`,
      });
    } else {
      shaped.push(s);
    }
  }

  shaped.sort((a, b) => a.earliest - b.earliest || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const s of shaped) {
    evidence.push({
      kind: "event",
      source: `events in namespace ${namespace} involvedObject Pod/${podName} event/${s.name}`,
      capturedAt: stamp,
      timing: "unknown",
      content: JSON.stringify(s.content, null, 2),
    });
  }

  return { evidence, missing };
}
