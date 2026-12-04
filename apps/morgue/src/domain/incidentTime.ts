import type { EvidenceBundle } from "@spectral/schema";
import { asTime, isRecord, parseJson } from "./time.js";

export interface IncidentTime {
  /** "died" only when captured evidence holds a termination time. Otherwise "captured". */
  kind: "died" | "captured";
  iso: string;
  /** The evidence item the time was read from, when kind is "died". */
  evidenceId?: string;
}

function terminatedAt(content: string): string | undefined {
  const json = parseJson(content);
  if (!isRecord(json)) return undefined;
  const times: string[] = [];
  for (const holder of [json["state"], json["lastState"]]) {
    if (!isRecord(holder)) continue;
    const terminated = holder["terminated"];
    if (!isRecord(terminated)) continue;
    const at = asTime(terminated["finishedAt"]);
    if (at) times.push(at);
  }
  return times.sort((a, b) => Date.parse(b) - Date.parse(a))[0];
}

/**
 * The time shown in "<pod> died at <time>". Read from the latest container
 * `terminated.finishedAt` in the captured evidence. When the evidence holds no
 * such time the title says "captured" and uses `collectedAt`, so the page never
 * states a time of death the evidence does not contain (Req 3.4).
 */
export function incidentTime(bundle: EvidenceBundle): IncidentTime {
  let best: { at: string; id: string } | undefined;
  for (const item of bundle.evidence) {
    if (item.kind !== "container_status") continue;
    const at = terminatedAt(item.content);
    if (at && (!best || Date.parse(at) > Date.parse(best.at))) best = { at, id: item.id };
  }
  if (best) return { kind: "died", iso: best.at, evidenceId: best.id };
  if (bundle.trigger === "pod_deleted") {
    // A deleted pod: the latest Killing event is the nearest captured time of death.
    let killed: { at: string; id: string } | undefined;
    for (const item of bundle.evidence) {
      if (item.kind !== "event") continue;
      const json = parseJson(item.content);
      if (!isRecord(json) || json["reason"] !== "Killing") continue;
      const at = asTime(json["lastTimestamp"]);
      if (at && (!killed || Date.parse(at) > Date.parse(killed.at))) killed = { at, id: item.id };
    }
    if (killed) return { kind: "died", iso: killed.at, evidenceId: killed.id };
  }
  return { kind: "captured", iso: bundle.collectedAt };
}
