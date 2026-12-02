import type { EvidenceBundle } from "@spectral/schema";

/** missingEvidence kinds always listed in `cannotEstablish` (Req 11.1). `pod_spec` is added for pod_deleted only. */
const ALLOWED_KINDS: ReadonlySet<string> = new Set([
  "container_status",
  "event",
  "previous_logs",
  "current_logs",
  "rollout",
  "node_condition",
]);

/** Kinds reported as lost for a deleted pod when no evidence item of that kind exists (Req 10.2). */
const DELETED_POD_KINDS = ["container_status", "previous_logs", "current_logs", "pod_spec"] as const;

export const NO_CHANGE_CAUSE_ENTRY = "rollout: no release change cause recorded";

export const OWNERSHIP_UNESTABLISHED_ENTRY = "rollout ownership could not be established";

export type CannotEstablishOptions = {
  /** Entries owned by Rules, such as the rollout notes (Req 8.11, 8.14). */
  notes?: readonly string[];
  /** Names of Rules that threw. Each becomes `rule <name> could not be evaluated` (Req 13.7). */
  failedRules?: readonly string[];
};

/**
 * Builds the `cannotEstablish` list (Req 8.11, 10.2, 10.3, 11, 15.3).
 *
 * Sources:
 *  1. `missingEvidence` records with an allowed kind, as `<kind>: <reason>`. Challenge_Removal
 *     records (reason REMOVED_REASON) use the same format and need no special case.
 *     `neighbor_pod` is never listed; `pod_spec` only when trigger is `pod_deleted`.
 *  2. Deleted-pod gaps: one entry per kind in DELETED_POD_KINDS with no evidence item, plus a
 *     termination reason / exit code entry when `container_status` is absent.
 *  3. `opts.notes` (Rule-owned entries) and one entry per name in `opts.failedRules`.
 *
 * Output is deduplicated and sorted in ascending code-unit order. Pure; does not mutate input.
 */
export function buildCannotEstablish(
  bundle: EvidenceBundle,
  opts: CannotEstablishOptions = {},
): string[] {
  const deleted = bundle.trigger === "pod_deleted";
  const entries = new Set<string>();

  for (const record of bundle.missingEvidence) {
    const kind: string = record.kind;
    if (ALLOWED_KINDS.has(kind) || (deleted && kind === "pod_spec")) {
      // Challenge_Removal records carry reason REMOVED_REASON and use this same format.
      entries.add(`${kind}: ${record.reason}`);
    }
  }

  if (deleted) {
    const present = new Set<string>(bundle.evidence.map((item) => item.kind));
    for (const kind of DELETED_POD_KINDS) {
      if (!present.has(kind)) {
        entries.add(`${kind}: cannot be established without container evidence`);
      }
    }
    if (!present.has("container_status")) {
      entries.add("container_status: termination reason and exit code cannot be established");
    }
  }

  for (const note of opts.notes ?? []) entries.add(note);
  for (const name of opts.failedRules ?? []) entries.add(`rule ${name} could not be evaluated`);

  return [...entries].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
