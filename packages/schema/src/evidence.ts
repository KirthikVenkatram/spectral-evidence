import { z } from "zod";
import { EvidenceId, EvidenceKind, IsoTimestamp, Timing } from "./primitives.js";

/**
 * Shape of the JSON text stored in the `content` of an `event` item.
 * Timestamps are absolute ISO strings or null. Relative ages such as "5m" are rejected.
 */
export const EventContent = z
  .looseObject({
    type: z.string(),
    reason: z.string(),
    message: z.string(),
    firstTimestamp: IsoTimestamp.nullable(),
    lastTimestamp: IsoTimestamp.nullable(),
    eventTime: IsoTimestamp.nullable(),
  })
  .refine((e) => e.firstTimestamp !== null || e.lastTimestamp !== null || e.eventTime !== null, {
    message: "At least one of firstTimestamp, lastTimestamp or eventTime must be set",
  });
export type EventContent = z.infer<typeof EventContent>;

export const EvidenceItem = z
  .strictObject({
    id: EvidenceId,
    kind: EvidenceKind,
    source: z.string().min(1),
    capturedAt: IsoTimestamp,
    timing: Timing,
    content: z.string(),
  })
  .superRefine((item, ctx) => {
    if (item.kind !== "event") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(item.content);
    } catch {
      ctx.addIssue({ code: "custom", path: ["content"], message: "Event content must be valid JSON" });
      return;
    }
    const result = EventContent.safeParse(parsed);
    if (result.success) return;
    for (const issue of result.error.issues) {
      ctx.addIssue({
        code: "custom",
        path: ["content", ...issue.path.map((p) => (typeof p === "symbol" ? String(p) : p))],
        message: issue.message,
      });
    }
  });
export type EvidenceItem = z.infer<typeof EvidenceItem>;

/** Evidence that was expected but not captured. Absence is recorded, never dropped. */
export const MissingEvidence = z.strictObject({
  kind: EvidenceKind,
  reason: z.string().min(1),
});
export type MissingEvidence = z.infer<typeof MissingEvidence>;
