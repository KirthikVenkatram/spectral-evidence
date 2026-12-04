import type { EvidenceItem } from "@spectral/schema";
import { isRecord, parseJson } from "./time.js";

const MAX = 90;

function clip(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > MAX ? `${one.slice(0, MAX - 1)}…` : one;
}

/** Kind with underscores shown as spaces (for example "container status"). */
export function kindLabel(kind: string): string {
  return kind.replace(/_/g, " ");
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const rec = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});

function containerStatus(json: Record<string, unknown>): string | undefined {
  const state = rec(json["state"]);
  const term = [rec(json["lastState"])["terminated"], state["terminated"]].find(isRecord);
  if (term) {
    const reason = str(term["reason"]) ?? "terminated";
    const code = term["exitCode"];
    return typeof code === "number" ? `${reason}, exit ${code}` : reason;
  }
  const waiting = str(rec(state["waiting"])["reason"]);
  if (waiting) return waiting;
  return isRecord(state["running"]) ? "running" : undefined;
}

function podSpec(json: Record<string, unknown>): string | undefined {
  const c = arr(json["containers"]).find(isRecord);
  const image = c ? str(c["image"]) : undefined;
  if (!c || !image) return undefined;
  const mem = str(rec(rec(c["resources"])["limits"])["memory"]);
  return `${image} · ${mem ? `${mem} memory limit` : "no memory limit"}`;
}

function rollout(json: Record<string, unknown>): string | undefined {
  let newest: Record<string, unknown> | undefined;
  for (const s of arr(json["replicaSets"]).filter(isRecord)) {
    if (typeof s["revision"] !== "number") continue;
    if (!newest || s["revision"] > (newest["revision"] as number)) newest = s;
  }
  if (!newest) return undefined;
  const cause = str(newest["changeCause"]);
  return cause ? `rev ${String(newest["revision"])} · ${cause}` : `rev ${String(newest["revision"])}`;
}

function nodeCondition(json: Record<string, unknown>): string | undefined {
  const mem = arr(json["conditions"]).filter(isRecord).find((c) => c["type"] === "MemoryPressure");
  const status = mem ? str(mem["status"]) : undefined;
  return status ? `MemoryPressure ${status}` : undefined;
}

function neighborPod(json: Record<string, unknown>): string | undefined {
  const name = str(json["name"]);
  const phase = str(json["phase"]);
  return name ? (phase ? `${name} · ${phase}` : name) : undefined;
}

/** Top-level scalar fields as "key: value", for JSON of a kind with no dedicated summary. */
function scalars(json: Record<string, unknown>): string | undefined {
  const parts = Object.entries(json)
    .filter(([, v]) => typeof v === "string" || typeof v === "number" || typeof v === "boolean")
    .map(([k, v]) => `${k}: ${String(v)}`);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

function eventLine(json: Record<string, unknown>): string | undefined {
  const reason = str(json["reason"]) ?? "";
  const message = str(json["message"]) ?? "";
  return reason && message ? `${reason}: ${message}` : reason || message || undefined;
}

/**
 * One line describing an evidence item for a compact row. Built only from the
 * item's own content, as text. JSON evidence is summarized per kind, and a row
 * never starts with a bare "{".
 */
export function evidenceSummary(item: Pick<EvidenceItem, "kind" | "content">): string {
  const json = parseJson(item.content);
  if (isRecord(json)) {
    const byKind: Record<string, (j: Record<string, unknown>) => string | undefined> = {
      event: eventLine,
      container_status: containerStatus,
      pod_spec: podSpec,
      rollout,
      node_condition: nodeCondition,
      neighbor_pod: neighborPod,
    };
    const line = byKind[item.kind]?.(json) ?? scalars(json);
    return clip(line ?? kindLabel(item.kind));
  }
  if (Array.isArray(json)) return clip(kindLabel(item.kind));
  const firstLine = item.content.split("\n").find((l) => l.trim() !== "");
  return clip(firstLine ?? "(empty)");
}
