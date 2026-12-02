import {
  SCHEMA_VERSION,
  hashContent,
  type EvidenceBundle,
  type EvidenceItem,
  type ManifestEntry,
  type MissingEvidence,
  type PodInfo,
} from "@spectral/schema";
import type { Trigger } from "@spectral/schema";
import { REDACTION_RULES_VERSION, redact, redactJsonStrings } from "./redact.js";

export interface AssembleInput {
  schemaVersion: typeof SCHEMA_VERSION;
  bundleId: string;
  collectedAt: string;
  cluster: string;
  namespace: string;
  pod: PodInfo;
  trigger: Trigger;
  /** In capture order, pre-redaction. */
  rawEvidence: Omit<EvidenceItem, "id">[];
  /** Pre-redaction reasons. */
  missingEvidence: MissingEvidence[];
}

export interface AssembleOutput {
  bundle: EvidenceBundle;
  redactedCount: number;
}

/** Thrown when an `event` item's content is not valid JSON. This is a programming error in the capturer. */
export class EventContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventContentError";
  }
}

function formatId(index: number): string {
  return `E${String(index + 1).padStart(3, "0")}`;
}

function redactContent(item: Omit<EvidenceItem, "id">, index: number): { content: string; count: number } {
  if (item.kind !== "event") {
    const r = redact(item.content);
    return { content: r.text, count: r.count };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(item.content);
  } catch {
    // Never echo the content: it may hold unredacted secrets.
    throw new EventContentError(`Event evidence at position ${index + 1} (${formatId(index)}) is not valid JSON`);
  }
  const r = redactJsonStrings(parsed);
  return { content: JSON.stringify(r.value), count: r.count };
}

export function buildBundle(input: AssembleInput): AssembleOutput {
  let redactedCount = 0;

  const evidence: EvidenceItem[] = input.rawEvidence.map((raw, index) => {
    const { content, count } = redactContent(raw, index);
    redactedCount += count;
    return {
      id: formatId(index),
      kind: raw.kind,
      source: raw.source,
      capturedAt: raw.capturedAt,
      timing: raw.timing,
      content,
    };
  });

  const missingEvidence: MissingEvidence[] = input.missingEvidence.map((m) => {
    const r = redact(m.reason);
    redactedCount += r.count;
    return { kind: m.kind, reason: r.text };
  });

  const entries: ManifestEntry[] = evidence.map((item) => ({
    evidenceId: item.id,
    sha256: hashContent(item.content),
  }));

  const bundle: EvidenceBundle = {
    schemaVersion: SCHEMA_VERSION,
    bundleId: input.bundleId,
    collectedAt: input.collectedAt,
    cluster: input.cluster,
    namespace: input.namespace,
    pod: input.pod,
    trigger: input.trigger,
    evidence,
    missingEvidence,
    manifest: { algorithm: "sha256", entries },
    redaction: { rulesVersion: REDACTION_RULES_VERSION, redactedCount },
  };

  return { bundle, redactedCount };
}
