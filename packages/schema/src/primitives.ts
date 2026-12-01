import { z } from "zod";

/** Evidence ID such as `E001`. Unique within a bundle. */
export const EvidenceId = z.string().regex(/^E\d{3}$/, "Evidence ID must match E followed by three digits");
export type EvidenceId = z.infer<typeof EvidenceId>;

/** ISO 8601 UTC timestamp, for example `2026-10-31T23:11:21Z`. */
export const IsoTimestamp = z.iso.datetime();
export type IsoTimestamp = z.infer<typeof IsoTimestamp>;

export const EVIDENCE_KINDS = [
  "container_status",
  "previous_logs",
  "current_logs",
  "event",
  "pod_spec",
  "rollout",
  "node_condition",
  "neighbor_pod",
] as const;
export const EvidenceKind = z.enum(EVIDENCE_KINDS);
export type EvidenceKind = z.infer<typeof EvidenceKind>;

export const TIMINGS = ["before_termination", "after_termination", "unknown"] as const;
export const Timing = z.enum(TIMINGS);
export type Timing = z.infer<typeof Timing>;

export const TRIGGERS = ["container_terminated", "pod_deleted", "image_pull_failure", "pod_failed"] as const;
export const Trigger = z.enum(TRIGGERS);
export type Trigger = z.infer<typeof Trigger>;

export const CLAIM_LEVELS = ["confirmed", "probable", "hypothesis"] as const;
export const ClaimLevel = z.enum(CLAIM_LEVELS);
export type ClaimLevel = z.infer<typeof ClaimLevel>;
