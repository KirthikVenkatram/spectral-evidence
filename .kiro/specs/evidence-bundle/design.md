# Design: evidence-bundle

## Overview

`packages/schema` exports Zod schemas, their inferred types and four helpers. It has no I/O. Everything is exported from `src/index.ts`. Tests sit next to the source.

## Dependencies

- `zod` (v4): schemas. Use `z.strictObject` and `z.iso.datetime()` (UTC `Z` only).
- `@noble/hashes`: SHA-256. `node:crypto` is unavailable in the browser, and the UI needs `hashContent` to verify bundles. This library runs in both.
- Dev: `vitest`, `fast-check`, `typescript` (strict).

## File layout

```
packages/schema/
  package.json
  tsconfig.json
  tsconfig.build.json      # excludes tests and test-only files
  vitest.config.ts
  src/
    index.ts
    primitives.ts          # EvidenceId, IsoTimestamp, EvidenceKind enums
    evidence.ts            # EvidenceItem, MissingEvidence, EventContent
    bundle.ts              # EvidenceBundle and cross-field rules
    answer.ts              # Claim, Answer
    hash.ts                # hashContent
    parse.ts               # parseBundle
    verify.ts              # verifyManifest
    challenge.ts           # withoutEvidence
    *.test.ts              # unit and property tests
    arbitraries.ts         # fast-check generators for valid bundles (test-only)
    test-helpers.ts        # buildBundle/buildItem for unit tests (test-only)
fixtures/
  oom-ghost.json
  probe-ghost.json
  image-ghost.json
```

## Schemas

### Primitives

| Name | Rule |
|---|---|
| `EvidenceId` | string matching `/^E\d{3}$/` |
| `IsoTimestamp` | `z.iso.datetime()`, UTC `Z` |
| `EvidenceKind` | enum of the eight kinds |
| `Timing` | enum `before_termination`, `after_termination`, `unknown` |
| `Trigger` | enum of the four triggers |
| `ClaimLevel` | enum `confirmed`, `probable`, `hypothesis` |

### EvidenceItem

`{ id, kind, source, capturedAt, timing, content }`. `source` is a non-empty string such as `pods/oom-ghost/log?container=hog&previous=true`. `content` is a plain string, so the manifest hashes exactly what is stored.

Item-level rule (`superRefine`): when `kind` is `event`, `content` must pass `EventContent`.

### EventContent (validated, not stored separately)

`content` is the JSON text of one event. After `JSON.parse`, it must match a loose object:

- `type`, `reason`, `message`: strings.
- `firstTimestamp`, `lastTimestamp`, `eventTime`: `IsoTimestamp | null`.
- Refinement: at least one of the three is non-null.
- Other keys (`count`, `involvedObject`, `source`) pass through.

A value such as `"5m"` fails `IsoTimestamp`. Invalid JSON adds a Zod issue at the item's `content` path. The parse is wrapped in `try/catch` so it cannot throw.

### MissingEvidence

`{ kind: EvidenceKind, reason: non-empty string }`.

### EvidenceBundle

Fields as listed in requirement 1, built with `z.strictObject`. Cross-field rules in one `superRefine`:

1. Evidence IDs are unique. Issue path points at the second occurrence.
2. Manifest entry IDs are unique, and the set of entry IDs equals the set of evidence IDs (no missing, no extra).
3. If `trigger === "image_pull_failure"`, each of `container_status`, `previous_logs`, `current_logs` has an evidence item or a `missingEvidence` entry.

No rule requires any evidence kind or any cause. Requirements 8.3 and 9.1 are satisfied by omission, and a unit test pins this down.

### Claim and Answer

- `Claim`: `{ id: non-empty string, text: non-empty string, level, citations: [{ evidenceId: EvidenceId, quote: non-empty string }].min(1) }`.
- `Answer`: `{ question, verdict (1..32 chars), claims, cannotEstablish: string[], silent: boolean }`.
- `Answer` refinements: `silent === true` implies `claims.length === 0`. Claim IDs are unique.

## Helpers

```ts
type ParseIssue = { path: string; message: string };
type ParseResult =
  | { success: true; data: EvidenceBundle }
  | { success: false; issues: ParseIssue[] };

parseBundle(input: unknown): ParseResult
hashContent(content: string): string   // lowercase hex of SHA-256 over UTF-8
verifyManifest(bundle: EvidenceBundle): VerifyResult
withoutEvidence(bundle: EvidenceBundle, evidenceId: string): ChallengeResult

type ChallengeResult =
  | { success: true; data: EvidenceBundle }
  | { success: false; issues: ParseIssue[] };   // same shape as parseBundle failures

type VerifyResult =
  | { ok: true }
  | { ok: false; mismatches: { evidenceId: string; reason: "hash_mismatch" | "missing_entry" | "unknown_entry" }[] };
```

- `parseBundle` calls `safeParse` inside `try/catch`. A throw (hostile getter, proxy) becomes one issue with an empty path. Paths are joined with `.`.
- `verifyManifest` takes a parsed bundle, builds a map from manifest entries, and compares `hashContent(item.content)` for each item. It also reports manifest entries with no matching item (`unknown_entry`) and items with no entry (`missing_entry`).
- `withoutEvidence` builds a new object. It filters `evidence` and `manifest.entries` by ID and appends `{ kind: removed.kind, reason: "removed in Evidence Challenge" }` to the end of `missingEvidence`. Every other field is copied as is. Remaining IDs are not renumbered, so citations from an earlier answer still point at the same items. It does not mutate its input. An unknown ID returns `{ success: false, issues: [{ path: "evidenceId", message: "No evidence item with id <id>" }] }`. A silent no-op would let the UI show a challenge that removed nothing, so the failure is explicit. The function never throws.
- The result stays valid by construction. Unique IDs and the one-to-one manifest survive the filter. The image-pull rule survives because the appended entry covers the removed item's kind. A `missingEvidence` entry for a kind that still has other evidence items is allowed (no rule forbids it), so removing one of several `event` items is valid.
- `parseBundle` checks structure and ID consistency. `verifyManifest` checks hashes. They are separate so a consumer can show a tampered bundle instead of refusing to load it.

## Fixtures

Shaped like `kubectl get ... -o json` output for the pods in `demo/haunted.yaml`. `demo/haunted.yaml` holds only manifests, not captured output, so the fixtures follow the standard Kubernetes field layout for events and container statuses.

Common values: cluster `kind-spectral`, namespace `haunted`, node `spectral-control-plane`, synthetic UIDs of the form `5a1e0000-0000-4000-8000-0000000000xx`, container IDs of the form `containerd://` plus 64 hex characters in a recognizable pattern. `redaction`: `{ rulesVersion: "0.0.0-fixture", redactedCount: 0 }`. Hashes are real SHA-256 over each item's `content`.

| Fixture | Trigger | Evidence | Missing |
|---|---|---|---|
| `oom-ghost` | `container_terminated` | container status (`OOMKilled`, 137), previous logs (`allocating`), events, pod spec (128Mi limit) | `rollout` (no controller owner), `neighbor_pod` (none captured) |
| `probe-ghost` | `container_terminated` | container status (`Completed`, 0), previous logs (nginx start-up, two `GET /nope` 404 requests from `kube-probe/1.31` as access and error lines, then the SIGQUIT shutdown lines), events (`Unhealthy` 404, `Killing`, `Started`), pod spec (liveness probe) | `rollout`, `neighbor_pod` |
| `image-ghost` | `image_pull_failure` | events (`ErrImagePull`, `ImagePullBackOff`), pod spec | `container_status`, `previous_logs`, `current_logs`, `rollout`, `neighbor_pod` |

All event timestamps are ISO strings.

`probe-ghost` timeline (UTC, 31 Oct 2026), consistent with `periodSeconds: 5` and `failureThreshold: 2` in `demo/haunted.yaml`:

- 23:11:21 the previous instance starts.
- 23:11:26 and 23:11:31 the probe requests `/nope` and gets 404.
- 23:11:31 the kubelet kills the container and nginx logs the SIGQUIT shutdown. It exits with code 0 at 23:11:32.
- The `Unhealthy` event has count 6 (two per instance across three instances). `Killing` has count 2. `Started` has count 3.
- 23:12:12 the third instance starts. The bundle is collected at 23:12:15.

The logs show the requests and the clean shutdown but never say why the container was killed. Only the `Unhealthy` and `Killing` events state that the liveness probe failed and triggered the restart.

## Testing

Unit tests (Vitest):
- Valid and invalid examples for each schema and refinement.
- Each fixture passes `parseBundle` and `verifyManifest`.
- Event with `"5m"` timestamp fails. Event with all timestamps null fails. Event with invalid JSON fails.
- `image_pull_failure` bundle with the three kinds in `missingEvidence` passes. With one kind unrecorded, it fails.
- A bundle with only `event` items and a clean-shutdown `previous_logs` passes.
- `silent: true` with claims fails. Claim with zero citations fails.

Property tests (fast-check, in `*.property.test.ts`):
1. **Round trip**: `parseBundle(JSON.parse(JSON.stringify(b)))` returns `b` for any `b` from `validBundleArb`.
2. **Tamper**: pick an evidence item and an index, change one character, and `verifyManifest` returns `ok: false` naming that ID. The replacement character always differs from the original.
3. **No throw**: `parseBundle(x)` does not throw for `fc.anything()` and for mutated valid bundles.
4. **Unique IDs**: every bundle accepted by `parseBundle` has unique evidence IDs. A valid bundle with one ID copied onto another item is rejected.
5. **Single removal** (`challenge.property.test.ts`): for any `b` from `validBundleArb` and any ID in `b`, `r = withoutEvidence(b, id)` succeeds, and `r.data` passes `parseBundle` and `verifyManifest`. The `evidence` and `manifest.entries` of `r.data` equal those of `b` minus the removed item. `r.data.missingEvidence` equals `b.missingEvidence` plus one `{ kind, reason: "removed in Evidence Challenge" }`. All other fields are equal. A deep clone of `b` taken before the call still equals `b` afterwards (no mutation).
6. **Repeated removal**: for any valid bundle and any permutation of a subset of its IDs, applying `withoutEvidence` in that order always succeeds with a bundle that passes `parseBundle` and `verifyManifest`. This includes removing every item, which leaves empty `evidence` and `manifest.entries`. For `image_pull_failure` bundles it also covers removing the last item of a kind.
7. **Unknown ID**: for any valid bundle and any string not among its IDs (including arbitrary strings), `withoutEvidence` returns `{ success: false }` with an `evidenceId` issue, does not throw, and does not mutate the input. Removing the same ID twice in a row fails the second time.

`validBundleArb` builds evidence first (unique IDs `E001..`, event items with generated ISO timestamps), then derives the manifest with `hashContent`, then picks a trigger and adds `missingEvidence` entries that satisfy the image-pull rule.

## Decisions

- **Manifest consistency in `parseBundle`, hashes in `verifyManifest`.** Structure is a schema concern. Integrity is a runtime check on content.
- **Event body is validated inside a string field.** The contract keeps `content: string` for uniform hashing and quoting, and still enforces absolute timestamps.
- **`node` is nullable.** A pod that never scheduled has no node. This goes beyond the field list in the request.
- **Citation resolution is not here.** The schema package has no access to the bundle when it validates a claim, and the validator belongs with the investigator.
