import type { EvidenceBundle, EvidenceItem } from "@spectral/schema";
import { asTime, isRecord, parseJson } from "./time.js";

export type TimelineKind = "rollout" | "restart" | "termination" | "deletion";

export interface TimelineEvent {
  kind: TimelineKind;
  /** The one evidence item the event is derived from. */
  evidenceId: string;
  /** ISO time read from that item. */
  at: string;
  /** Short text for the strip, built from fixed templates and values in the item. */
  text: string;
  /** A substring of the item's `content`, found with `indexOf`, never reconstructed. */
  quote: string;
}

/** The quote, only when it occurs verbatim in the content. */
function located(content: string, quote: unknown): string | undefined {
  return typeof quote === "string" && quote !== "" && content.indexOf(quote) !== -1 ? quote : undefined;
}

function rolloutEvent(item: EvidenceItem): TimelineEvent[] {
  const json = parseJson(item.content);
  if (!isRecord(json) || !Array.isArray(json["replicaSets"])) return [];
  let newest: { at: string; cause: unknown; time: number } | undefined;
  for (const rs of json["replicaSets"] as unknown[]) {
    if (!isRecord(rs)) continue;
    const at = asTime(rs["creationTimestamp"]);
    if (!at) continue;
    const time = Date.parse(at);
    if (!newest || time > newest.time) newest = { at, cause: rs["changeCause"], time };
  }
  if (!newest) return [];
  const quote = located(item.content, newest.cause) ?? located(item.content, newest.at);
  if (!quote) return [];
  const text = typeof newest.cause === "string" && quote === newest.cause ? `Rollout: ${quote}` : "Rollout";
  return [{ kind: "rollout", evidenceId: item.id, at: newest.at, text, quote }];
}

function statusEvent(item: EvidenceItem): TimelineEvent[] {
  const json = parseJson(item.content);
  if (!isRecord(json)) return [];
  let latest: { at: string; reason: unknown; exitCode: unknown; time: number } | undefined;
  for (const holder of [json["state"], json["lastState"]]) {
    if (!isRecord(holder) || !isRecord(holder["terminated"])) continue;
    const t = holder["terminated"];
    const at = asTime(t["finishedAt"]);
    if (!at) continue;
    const time = Date.parse(at);
    if (!latest || time > latest.time) latest = { at, reason: t["reason"], exitCode: t["exitCode"], time };
  }
  if (!latest) return [];
  const quote = located(item.content, latest.reason);
  if (!quote) return [];
  const exit = typeof latest.exitCode === "number" ? `, exit ${latest.exitCode}` : "";
  return [{ kind: "termination", evidenceId: item.id, at: latest.at, text: `${quote}${exit}`, quote }];
}

function eventEvent(item: EvidenceItem): TimelineEvent[] {
  const json = parseJson(item.content);
  if (!isRecord(json)) return [];
  const at = asTime(json["lastTimestamp"]) ?? asTime(json["firstTimestamp"]);
  if (!at) return [];
  const reason = json["reason"];
  if (reason === "BackOff") {
    const quote = located(item.content, reason);
    return quote ? [{ kind: "restart", evidenceId: item.id, at, text: "Container restarts, BackOff", quote }] : [];
  }
  if (reason === "Killing") {
    const quote = located(item.content, reason);
    return quote ? [{ kind: "deletion", evidenceId: item.id, at, text: "Container is killed", quote }] : [];
  }
  return [];
}

/**
 * Key events (rollout, restart, termination, deletion) derived only from captured
 * evidence (Req 4). Malformed content is skipped. Sorted by time, then evidence ID.
 */
export function timelineEvents(bundle: EvidenceBundle): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const item of bundle.evidence) {
    if (item.kind === "rollout") out.push(...rolloutEvent(item));
    else if (item.kind === "container_status") out.push(...statusEvent(item));
    else if (item.kind === "event") out.push(...eventEvent(item));
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.evidenceId < b.evidenceId ? -1 : a.evidenceId > b.evidenceId ? 1 : 0));
}
