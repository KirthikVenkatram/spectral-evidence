import type { Citation, EvidenceBundle } from "@spectral/schema";
import { safeParseContainerStatus } from "../content/containerStatus.js";
import { safeParseEvent } from "../content/event.js";
import { safeParseRollout } from "../content/rollout.js";
import { parseIso } from "../time.js";
import type { RuleResult } from "./types.js";

export const ROLLOUT_WINDOW_SECONDS = 600;

/**
 * Unlike the other Rules, the rollout Rule returns more than a Claim:
 * - `result`: the `rollout` Claim, or undefined when no Release_Pair exists
 *   (Requirements 8.7, 8.10, 8.15). Level is always `probable`.
 * - `noChangeCause`: true when a `rollout` item lists ReplicaSets and every
 *   `changeCause` is null (Requirement 8.11). `classify` uses it to add a
 *   `cannotEstablish` entry. It is independent of `result`.
 * - `ownershipUnestablished`: true when a `rollout` item lists ReplicaSets and
 *   none owns the pod (Requirement 8.14).
 *
 * All values are recomputed from the live bundle on every call. Ownership comes
 * from `bundle.pod` and `bundle.trigger`, which an Evidence Challenge never changes.
 */
export type RolloutOutcome = {
  result?: RuleResult;
  noChangeCause: boolean;
  ownershipUnestablished: boolean;
};

type Release = {
  itemId: string;
  name: string;
  revision: number;
  changeCause: string;
  nameQuote: string;
  quote: string;
  time: number;
};

type Failure = { itemId: string; quote: string; time: number };

/** Raw-content form of a string value, so the quote is a verbatim substring. */
function rawQuote(content: string, value: string): string | undefined {
  if (content.includes(value)) return value;
  const escaped = JSON.stringify(value).slice(1, -1);
  return content.includes(escaped) ? escaped : undefined;
}

function failureAt(itemId: string, content: string, stamp: string | null | undefined): Failure | undefined {
  const date = parseIso(stamp);
  if (!date || stamp == null) return undefined;
  const quote = rawQuote(content, stamp);
  return quote === undefined ? undefined : { itemId, quote, time: date.getTime() };
}

/** Names of the ReplicaSets named in `pod.ownerReferences` (Requirement 8.13). */
export function ownerNames(bundle: EvidenceBundle): string[] {
  return bundle.pod.ownerReferences.filter((o) => o.kind === "ReplicaSet").map((o) => o.name);
}

/** Pod-name prefix match: `podName` is `R-<id>` with a non-empty `<id>` that has no `-`. */
function ownsByPodName(podName: string, replicaSetName: string): boolean {
  const prefix = `${replicaSetName}-`;
  if (!podName.startsWith(prefix)) return false;
  const rest = podName.slice(prefix.length);
  return rest.length > 0 && !rest.includes("-");
}

function collectReleases(bundle: EvidenceBundle): {
  releases: Release[];
  noChangeCause: boolean;
  ownershipUnestablished: boolean;
} {
  const releases: Release[] = [];
  let listed = 0;
  let withCause = 0;
  let owned = 0;
  const names = ownerNames(bundle);
  // The pod-name prefix is used only for a deleted pod with no ReplicaSet owner reference.
  const byPodName = names.length === 0 && bundle.trigger === "pod_deleted";
  for (const item of bundle.evidence) {
    if (item.kind !== "rollout") continue;
    const parsed = safeParseRollout(item.content);
    if (!parsed) continue;
    for (const rs of parsed.replicaSets) {
      listed += 1;
      if (rs.changeCause !== null) withCause += 1;
      const isOwner = byPodName ? ownsByPodName(bundle.pod.name, rs.name) : names.includes(rs.name);
      if (!isOwner) continue;
      owned += 1;
      if (rs.changeCause === null) continue;
      const date = parseIso(rs.creationTimestamp);
      const quote = rawQuote(item.content, rs.changeCause);
      const nameQuote = rawQuote(item.content, rs.name);
      if (!date || quote === undefined || nameQuote === undefined) continue;
      releases.push({
        itemId: item.id,
        name: rs.name,
        revision: rs.revision,
        changeCause: rs.changeCause,
        nameQuote,
        quote,
        time: date.getTime(),
      });
    }
  }
  return {
    releases,
    noChangeCause: listed > 0 && withCause === 0,
    ownershipUnestablished: listed > 0 && owned === 0,
  };
}

function collectFailures(bundle: EvidenceBundle): Failure[] {
  const failures: Failure[] = [];
  for (const item of bundle.evidence) {
    if (item.kind === "event") {
      const ev = safeParseEvent(item.content);
      if (!ev || ev.type !== "Warning") continue;
      const f = failureAt(item.id, item.content, ev.firstTimestamp);
      if (f) failures.push(f);
    } else if (item.kind === "container_status") {
      const cs = safeParseContainerStatus(item.content);
      if (!cs) continue;
      for (const block of [cs.lastState?.terminated, cs.state?.terminated]) {
        if (block == null || block.exitCode == null || block.exitCode === 0) continue;
        const f = failureAt(item.id, item.content, block.finishedAt);
        if (f) failures.push(f);
      }
    }
  }
  return failures;
}

export function rolloutRule(bundle: EvidenceBundle): RolloutOutcome {
  const { releases, noChangeCause, ownershipUnestablished } = collectReleases(bundle);
  const failures = collectFailures(bundle);
  const windowMs = ROLLOUT_WINDOW_SECONDS * 1000;

  let best: { release: Release; supporting: Failure[] } | undefined;
  for (const release of releases) {
    // Inclusive at both ends: creation <= Failure_Time <= creation + 600 s.
    const supporting = failures.filter((f) => f.time >= release.time && f.time - release.time <= windowMs);
    if (supporting.length === 0) continue;
    const better =
      best === undefined ||
      release.revision > best.release.revision ||
      (release.revision === best.release.revision && release.name < best.release.name);
    if (better) best = { release, supporting };
  }

  if (!best) return { noChangeCause, ownershipUnestablished };

  const { release, supporting } = best;
  const earliest = Math.min(...supporting.map((f) => f.time));
  const pairSeconds = Math.floor((earliest - release.time) / 1000);

  // Release citations first (owning ReplicaSet name, then changeCause), then failures ordered by id.
  const citations: Citation[] = [
    { evidenceId: release.itemId, quote: release.nameQuote },
    { evidenceId: release.itemId, quote: release.quote },
  ];
  const seen = new Set(citations.map((c) => `${c.evidenceId}\u0000${c.quote}`));
  const failureCitations: Citation[] = [];
  for (const f of supporting) {
    const key = `${f.itemId}\u0000${f.quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    failureCitations.push({ evidenceId: f.itemId, quote: f.quote });
  }
  failureCitations.sort((a, b) => (a.evidenceId < b.evidenceId ? -1 : a.evidenceId > b.evidenceId ? 1 : 0));
  citations.push(...failureCitations);

  return {
    result: {
      id: "rollout",
      level: "probable",
      text: `failures followed ${release.changeCause} within ${pairSeconds} seconds`,
      citations,
      category: "ROLLOUT",
    },
    noChangeCause,
    ownershipUnestablished,
  };
}
