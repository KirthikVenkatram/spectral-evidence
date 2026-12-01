# Requirements: evidence-bundle

## Introduction

`packages/schema` is the shared Zod contract for Spectral Evidence. The collector writes `EvidenceBundle` files. The classifier and investigator read them. The investigator returns an `Answer` made of cited `Claim` objects. The UI renders both. This spec covers the schemas and four helpers. It does not cover collecting data, the LLM or the UI.

## Glossary

- **Bundle**: one `EvidenceBundle`, a snapshot of what was captured about one pod incident.
- **Evidence item**: one `EvidenceItem` in a bundle, addressed by its ID (`E001`, `E002`, ...).
- **Manifest**: the list of SHA-256 hashes, one per evidence item.

## Requirements

### 1. EvidenceBundle schema

**User story:** As a package author, I want one bundle schema, so that every package reads and writes the same shape.

Acceptance criteria:
1. The `EvidenceBundle` schema SHALL define these fields: `schemaVersion`, `bundleId`, `collectedAt`, `cluster`, `namespace`, `pod`, `trigger`, `evidence`, `missingEvidence`, `manifest`, `redaction`.
2. `schemaVersion` SHALL be the literal `"1.0.0"`.
3. `collectedAt` SHALL be an ISO 8601 UTC timestamp.
4. `cluster` SHALL be the kubeconfig context name.
5. `pod` SHALL contain `name`, `uid`, `node`, `labels` and `ownerReferences`. `node` SHALL accept `null` for a pod that was never scheduled.
6. `ownerReferences` entries SHALL contain `apiVersion`, `kind`, `name` and `uid`.
7. `trigger` SHALL be one of `container_terminated`, `pod_deleted`, `image_pull_failure`, `pod_failed`.
8. `manifest` SHALL contain `algorithm` (the literal `"sha256"`) and `entries`, a list of `{ evidenceId, sha256 }`.
9. `redaction` SHALL contain `rulesVersion` and `redactedCount` (a non-negative integer).
10. The schema SHALL reject unknown keys.

### 2. EvidenceItem schema

**User story:** As an investigator, I want typed, addressable evidence, so that claims can cite it.

Acceptance criteria:
1. An evidence item SHALL contain `id`, `kind`, `source`, `capturedAt`, `timing` and `content`.
2. `id` SHALL match `/^E\d{3}$/`.
3. `kind` SHALL be one of `container_status`, `previous_logs`, `current_logs`, `event`, `pod_spec`, `rollout`, `node_condition`, `neighbor_pod`.
4. `source` SHALL be a non-empty string that says where the item came from.
5. `capturedAt` SHALL be an ISO 8601 UTC timestamp.
6. `timing` SHALL be one of `before_termination`, `after_termination`, `unknown`.
7. `content` SHALL be a string.
8. IF two evidence items in one bundle share an `id`, THEN the bundle SHALL fail validation.

### 3. MissingEvidence schema

**User story:** As an SRE, I want absent evidence recorded, so that I can tell "not captured" from "not there".

Acceptance criteria:
1. A missing-evidence entry SHALL contain `kind` (same values as evidence `kind`) and `reason` (non-empty string).
2. The bundle SHALL always include `missingEvidence`. An empty list SHALL be valid.

### 4. Claim schema

**User story:** As a reviewer, I want every claim to carry its citations, so that I can check it.

Acceptance criteria:
1. A claim SHALL contain `id`, `text`, `level` and `citations`.
2. `level` SHALL be one of `confirmed`, `probable`, `hypothesis`.
3. `citations` SHALL be a list of `{ evidenceId, quote }` with at least one entry.
4. `evidenceId` SHALL match the evidence ID pattern. `quote` SHALL be a non-empty string.
5. The schema SHALL NOT check that an ID exists in a bundle or that a quote appears in its evidence. The investigator's claim validator does that.

### 5. Answer schema

**User story:** As the UI, I want a board-ready answer, so that I can show a verdict and its claims.

Acceptance criteria:
1. An answer SHALL contain `question`, `verdict`, `claims`, `cannotEstablish` and `silent`.
2. `verdict` SHALL be a short word or phrase of 1 to 32 characters.
3. `cannotEstablish` SHALL be a list of strings.
4. IF `silent` is `true`, THEN `claims` SHALL be empty.
5. Claim IDs in one answer SHALL be unique.

### 6. Helpers

**User story:** As a package author, I want safe parsing and integrity checks, so that bad input never crashes a consumer.

Acceptance criteria:
1. `parseBundle(input: unknown)` SHALL return `{ success: true, data }` or `{ success: false, issues }`. It SHALL NOT throw for any input.
2. Each issue SHALL contain a `path` and a `message`.
3. `hashContent(content)` SHALL return the lowercase SHA-256 hex digest of the UTF-8 bytes of `content`.
4. `hashContent` SHALL work in Node and in the browser.
5. `verifyManifest(bundle)` SHALL recompute the hash of every evidence item and compare it to the manifest.
6. `verifyManifest` SHALL report each mismatch with the evidence ID and a reason: `hash_mismatch`, `missing_entry` or `unknown_entry`.
7. `parseBundle` SHALL reject a bundle whose manifest entries do not map one-to-one to evidence IDs.
8. `withoutEvidence(bundle, evidenceId)` SHALL return `{ success: true, data }`, where `data` is a new bundle that omits the evidence item with that ID and its manifest entry.
9. `withoutEvidence` SHALL append one `missingEvidence` entry with the removed item's `kind` and the reason `"removed in Evidence Challenge"`.
10. `withoutEvidence` SHALL NOT mutate its input, renumber the remaining evidence IDs, or change any other field.
11. The `data` bundle returned by `withoutEvidence` SHALL pass `parseBundle` and `verifyManifest`.
12. IF `evidenceId` does not match any evidence item, THEN `withoutEvidence` SHALL return `{ success: false, issues }` with one issue whose `path` is `evidenceId` and whose `message` names the unknown ID. It SHALL NOT throw and SHALL NOT return a bundle.

### 7. Event timestamps

**User story:** As an investigator, I want events with absolute times, so that I can order them against termination.

Acceptance criteria:
1. The `content` of an `event` item SHALL be a JSON string of one Kubernetes event.
2. The event SHALL contain `type`, `reason` and `message` as strings.
3. `firstTimestamp`, `lastTimestamp` and `eventTime` SHALL each be an ISO 8601 UTC string or `null`.
4. At least one of the three timestamps SHALL be non-null.
5. IF a timestamp is a relative age (for example `5m` or `2h13m`), THEN the bundle SHALL fail validation.
6. IF an `event` item's content is not valid JSON, THEN the bundle SHALL fail validation.

### 8. Container that never started

**User story:** As an SRE, I want image pull failures to be valid bundles, so that I can investigate them.

Acceptance criteria:
1. A bundle with trigger `image_pull_failure` SHALL be valid with no `container_status`, `previous_logs` or `current_logs` evidence.
2. WHEN trigger is `image_pull_failure`, each of `container_status`, `previous_logs` and `current_logs` SHALL have either an evidence item or a `missingEvidence` entry.
3. The schema SHALL NOT require any evidence kind for any trigger.

### 9. Cause that appears only in events

**User story:** As an SRE, I want bundles where logs look clean, so that a liveness-probe kill is still representable.

Acceptance criteria:
1. The schema SHALL NOT require a cause field, a cause-bearing log line or a non-zero exit code.
2. A bundle SHALL be valid when `previous_logs` shows a clean shutdown and the cause appears only in `event` items.

### 10. Fixtures

**User story:** As a developer, I want realistic synthetic bundles, so that every package can test against them.

Acceptance criteria:
1. `fixtures/` SHALL contain `oom-ghost.json`, `probe-ghost.json` and `image-ghost.json`.
2. Each fixture SHALL be shaped like `kubectl` output for the matching pod in `demo/haunted.yaml`.
3. Each fixture SHALL use synthetic UIDs and container IDs only.
4. Each fixture SHALL pass `parseBundle` and `verifyManifest`.
5. `oom-ghost` SHALL show an `OOMKilled` termination with exit code 137.
6. `probe-ghost` SHALL show a clean exit (code 0). Its `previous_logs` SHALL include nginx access and error lines for `GET /nope` requests answered with 404 from user agent `kube-probe`, followed by the shutdown lines. The `Unhealthy` and `Killing` events SHALL be the only evidence that the liveness probe caused the kill.
7. `image-ghost` SHALL use trigger `image_pull_failure` and record `container_status`, `previous_logs` and `current_logs` in `missingEvidence`.

### 11. Property-based tests

**User story:** As a maintainer, I want properties that hold for any input, so that the contract stays honest.

Acceptance criteria:
1. A fast-check property SHALL show that serializing any valid bundle to JSON and parsing it returns an equal bundle.
2. A fast-check property SHALL show that `verifyManifest` fails when any one character of any evidence content changes.
3. A fast-check property SHALL show that `parseBundle` never throws on arbitrary input.
4. A fast-check property SHALL show that any bundle accepted by `parseBundle` has unique evidence IDs, and that a bundle with a duplicated ID is rejected.
5. A fast-check property SHALL show that for any valid bundle and any of its evidence IDs, `withoutEvidence` succeeds with a bundle that passes `parseBundle` and `verifyManifest`, lacks that item and its manifest entry, gains exactly one matching `missingEvidence` entry, and leaves every other evidence item and field unchanged.
6. A fast-check property SHALL show that removing evidence items one after another, in any order, always succeeds with a bundle that passes `parseBundle` and `verifyManifest`, and that the input bundle is never mutated.
7. A fast-check property SHALL show that `withoutEvidence` with an ID not in the bundle returns a failure result, never throws, and does not mutate the input. A removed ID removed a second time also fails.
7. Property tests SHALL live next to the source they cover.

## Out of scope

- Collecting data from a cluster.
- Calling an LLM.
- Rendering the UI.
- Checking that a citation resolves against a bundle (investigator package).
- The Evidence Challenge flow itself: choosing which item to remove, re-asking the investigator and showing the result. This spec only provides `withoutEvidence`.
