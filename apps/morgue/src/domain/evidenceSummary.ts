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

/**
 * One line describing an evidence item for a compact row. Built only from the
 * item's own content, as text. Events read "Reason: message".
 */
export function evidenceSummary(item: Pick<EvidenceItem, "kind" | "content">): string {
  const json = parseJson(item.content);
  if (item.kind === "event" && isRecord(json)) {
    const reason = typeof json["reason"] === "string" ? json["reason"] : "";
    const message = typeof json["message"] === "string" ? json["message"] : "";
    const joined = reason && message ? `${reason}: ${message}` : reason || message;
    if (joined) return clip(joined);
  }
  const firstLine = item.content.split("\n").find((l) => l.trim() !== "");
  return clip(firstLine ?? "(empty)");
}
