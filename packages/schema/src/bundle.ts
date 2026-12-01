import { z } from "zod";
import { EvidenceItem, MissingEvidence } from "./evidence.js";
import { EvidenceId, IsoTimestamp, Trigger, type EvidenceKind } from "./primitives.js";

export const SCHEMA_VERSION = "1.0.0";

export const OwnerReference = z.strictObject({
  apiVersion: z.string().min(1),
  kind: z.string().min(1),
  name: z.string().min(1),
  uid: z.string().min(1),
});
export type OwnerReference = z.infer<typeof OwnerReference>;

export const PodInfo = z.strictObject({
  name: z.string().min(1),
  uid: z.string().min(1),
  /** Null when the pod was never scheduled. */
  node: z.string().min(1).nullable(),
  labels: z.record(z.string(), z.string()),
  ownerReferences: z.array(OwnerReference),
});
export type PodInfo = z.infer<typeof PodInfo>;

export const ManifestEntry = z.strictObject({
  evidenceId: EvidenceId,
  sha256: z.string().regex(/^[0-9a-f]{64}$/, "sha256 must be 64 lowercase hex characters"),
});
export type ManifestEntry = z.infer<typeof ManifestEntry>;

export const Manifest = z.strictObject({
  algorithm: z.literal("sha256"),
  entries: z.array(ManifestEntry),
});
export type Manifest = z.infer<typeof Manifest>;

export const Redaction = z.strictObject({
  rulesVersion: z.string().min(1),
  redactedCount: z.number().int().nonnegative(),
});
export type Redaction = z.infer<typeof Redaction>;

/** Kinds that must be either captured or recorded as missing when a container never started. */
const IMAGE_PULL_REQUIRED_KINDS: readonly EvidenceKind[] = ["container_status", "previous_logs", "current_logs"];

export const EvidenceBundle = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    bundleId: z.string().min(1),
    collectedAt: IsoTimestamp,
    cluster: z.string().min(1),
    namespace: z.string().min(1),
    pod: PodInfo,
    trigger: Trigger,
    evidence: z.array(EvidenceItem),
    missingEvidence: z.array(MissingEvidence),
    manifest: Manifest,
    redaction: Redaction,
  })
  .superRefine((bundle, ctx) => {
    // 1. Evidence IDs are unique.
    const evidenceIds = new Set<string>();
    bundle.evidence.forEach((item, i) => {
      if (evidenceIds.has(item.id)) {
        ctx.addIssue({ code: "custom", path: ["evidence", i, "id"], message: `Duplicate evidence ID ${item.id}` });
      }
      evidenceIds.add(item.id);
    });

    // 2. Manifest entries map one-to-one to evidence IDs.
    const entryIds = new Set<string>();
    bundle.manifest.entries.forEach((entry, i) => {
      if (entryIds.has(entry.evidenceId)) {
        ctx.addIssue({
          code: "custom",
          path: ["manifest", "entries", i, "evidenceId"],
          message: `Duplicate manifest entry for ${entry.evidenceId}`,
        });
      } else if (!evidenceIds.has(entry.evidenceId)) {
        ctx.addIssue({
          code: "custom",
          path: ["manifest", "entries", i, "evidenceId"],
          message: `Manifest entry ${entry.evidenceId} has no evidence item`,
        });
      }
      entryIds.add(entry.evidenceId);
    });
    for (const id of evidenceIds) {
      if (!entryIds.has(id)) {
        ctx.addIssue({ code: "custom", path: ["manifest", "entries"], message: `Evidence ${id} has no manifest entry` });
      }
    }

    // 3. An image pull failure may lack container status and logs, but only if the absence is recorded.
    if (bundle.trigger === "image_pull_failure") {
      for (const kind of IMAGE_PULL_REQUIRED_KINDS) {
        const captured = bundle.evidence.some((e) => e.kind === kind);
        const recorded = bundle.missingEvidence.some((m) => m.kind === kind);
        if (!captured && !recorded) {
          ctx.addIssue({
            code: "custom",
            path: ["missingEvidence"],
            message: `Trigger image_pull_failure requires ${kind} evidence or a missingEvidence entry for it`,
          });
        }
      }
    }
  });
export type EvidenceBundle = z.infer<typeof EvidenceBundle>;
