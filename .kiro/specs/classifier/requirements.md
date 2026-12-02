# Requirements Document

## Introduction

The Classifier is a pure TypeScript library in `packages/classifier`. It turns one `EvidenceBundle` into a verdict word, a list of cited claims, and a list of things that cannot be established. It uses deterministic rules only. It makes no LLM call, no network call, and imports nothing from `node:`, because the web app runs it in the browser.

This spec also adds `validateCitations(bundle, claims)` to `packages/schema`. The Classifier and the future Investigator both use it to check that every citation points at a real evidence item and quotes it verbatim.

All bundle, evidence, claim and level types come from `packages/schema`. The Classifier does not redefine them. The only new schema is the Classifier output, which is built from the schema `Claim`.

This spec also adds a `testing` subpath export to `packages/schema` (`@spectral/schema/testing`) that publishes the schema package's fast-check arbitraries. The Classifier's property tests import their generators from it and do not duplicate them. The main entry point `packages/schema/src/index.ts` does not re-export them.

The Evidence Challenge depends on this package. When the user removes an evidence item with `withoutEvidence`, the Classifier must be able to lower its certainty and must not raise it. Requirements 14 and 15 protect that property.

Evidence available in the real demo bundles (`fixtures/captured/*.json`) shaped these requirements:

- `container_status` content is pretty-printed JSON with `state`, `lastState`, `restartCount`. `event` content is compact JSON. `rollout` content lists ReplicaSets with `revision`, `changeCause`, `creationTimestamp`. `node_condition` content lists conditions with `type` and `status`.
- Timestamps in the real bundles: in `grimstone-payments-worker` the ReplicaSet for `release v2.4.0` (revision 2) was created at `2026-12-02T09:42:58Z`, the `Unhealthy` and `BackOff` Warning events first occurred at 09:43:31Z and 09:43:33Z, and the `OOMKilled` block finished at 09:44:07Z. In `grimstone-deleted-pod` the same release was created at 09:42:58Z, the `Unhealthy` Warning event has `firstTimestamp` 09:42:58Z (the same second as the creation), and the `BackOff` Warning event has `firstTimestamp` 09:43:00Z. A pod cannot fail before its ReplicaSet exists, so a failure in the same second as the creation counts (Requirement 8). The pair-based rollout rule therefore produces a `rollout` Claim for `grimstone-deleted-pod` as well, citing both events.
- Ownership in the real bundles: `grimstone-payments-worker` has `pod.ownerReferences` naming ReplicaSet `payments-worker-744897fb67`, which is the release v2.4.0 ReplicaSet. `grimstone-deleted-pod` has empty `ownerReferences` (the pod is gone), so ownership comes from the pod name `payments-worker-744897fb67-p29tq`, whose prefix `payments-worker-744897fb67` is the same ReplicaSet. The other ReplicaSet in both rollout items, `payments-worker-df9bb4dff` (release v2.3.0), owns neither pod.
- `grimstone-payments-worker` also holds a readiness-probe `Unhealthy` event. That event is not a liveness failure and must not confirm a probe verdict.
- `probe-ghost` has `kube-probe` 404 access-log lines in both log items, and no rollout item.
- `grimstone-deleted-pod` contains no evidence item that states the pod is gone. The deletion is known only from the `trigger` and from `missingEvidence` reasons. This conflicts with the user's rule 6 and is handled in Requirement 10.

Assumptions made in this document:

- Each rule produces at most one claim, with a fixed claim ID. The claim level is the highest level any evidence supports.
- The rollout window is 600 seconds, inclusive at both ends, and starts at the ReplicaSet creation second. The rollout Claim is built from (release, failure) pairs, not from one earliest failure timestamp. A failure pairs only with the release whose ReplicaSet owns the failing pod. Ownership comes from `pod.ownerReferences`, or, for a deleted pod with no ReplicaSet owner reference, from the pod-name prefix.
- The property and fixture tests are mandatory acceptance criteria, not optional tasks.
- The OOM rule checks both `lastState.terminated` and `state.terminated`.
- A readiness-probe failure does not count as a liveness failure.

Out of scope: the LLM, the Investigator, the UI, and any change to the Collector.

## Glossary

- **Classifier**: The library in `packages/classifier` that exposes `classify(bundle)`.
- **Bundle**: An `EvidenceBundle` as defined by `packages/schema`.
- **Evidence_Item**: An `EvidenceItem` as defined by `packages/schema`.
- **Claim**: A `Claim` as defined by `packages/schema`: `id`, `text`, `level`, and one or more citations.
- **Citation**: A `Citation` as defined by `packages/schema`: `evidenceId` and `quote`.
- **Level**: One of `confirmed`, `probable`, `hypothesis`, as `ClaimLevel` in `packages/schema`. The order is `confirmed` above `probable` above `hypothesis`.
- **Findings**: The Classifier output object `{ verdict, claims, cannotEstablish }`, defined as a Zod schema in `packages/classifier`.
- **Verdict**: A string that is exactly one of `OOM`, `PROBE`, `IMAGE`, `ROLLOUT`, `DELETED`, `UNKNOWN`.
- **Rule**: One of the six evidence rules: `oom`, `probe`, `image`, `rollout`, `node-memory`, `deleted`. The claim ID of a Rule is its name.
- **Category_Rule**: A Rule that maps to a Verdict: `oom` to `OOM`, `probe` to `PROBE`, `image` to `IMAGE`, `rollout` to `ROLLOUT`, `deleted` to `DELETED`. The `node-memory` Rule maps to no Verdict.
- **Condition_Quote**: A Verbatim_Quote of a `node_condition` item that starts at the `"type": "MemoryPressure"` text and ends at the end of the `"status"` text of that same condition, for example `"type": "MemoryPressure",\n      "status": "False"` in the pretty-printed content of fixture item E010. It contains both the condition type and its status.
- **Verbatim_Quote**: A Citation `quote` that is a character-for-character, case-sensitive substring of the cited Evidence_Item `content`, with no normalization.
- **Citation_Validator**: The function `validateCitations(bundle, claims)` in `packages/schema`.
- **Citation_Result**: The return type of the Citation_Validator: `{ ok: true }` or `{ ok: false, issues }`.
- **Citation_Issue**: One entry of `issues`: `claimId`, `citationIndex` (a number, or `null` for a claim without citations), `evidenceId` (a string, or `null`), and `reason`, one of `unknown_evidence`, `quote_not_found`, `no_citations`.
- **Owning_ReplicaSet**: The ReplicaSet entry in the `rollout` Evidence_Item that owns the failing pod. A ReplicaSet entry owns the pod WHEN its `name` equals the `name` of an entry of kind `ReplicaSet` in `pod.ownerReferences` of the Bundle. WHEN `pod.ownerReferences` has no entry of kind `ReplicaSet` and the Bundle `trigger` equals `pod_deleted`, a ReplicaSet entry owns the pod WHEN `pod.name` equals the entry `name`, a hyphen, and a non-empty suffix that contains no hyphen (pod `name-<rshash>-<id>` belongs to ReplicaSet `name-<rshash>`). Otherwise no ReplicaSet entry owns the pod.
- **Release_Item**: The Owning_ReplicaSet entry, WHEN that entry has a non-null `changeCause` and a parseable `creationTimestamp`. No other ReplicaSet entry is a Release_Item.
- **Failure_Item**: An Evidence_Item of kind `event` whose `type` is `Warning` and whose `firstTimestamp` parses, or of kind `container_status` that has a `terminated` block in `lastState` or `state` with `exitCode` other than 0 and a `finishedAt` that parses. Its Failure_Time is the `firstTimestamp` or the `finishedAt` respectively.
- **Supporting_Failure**: For a Release_Item, a Failure_Item whose Failure_Time is equal to or later than the Release_Item `creationTimestamp` and at most the Rollout_Window later. The window is inclusive at both ends.
- **Release_Pair**: A Release_Item together with the non-empty set of all its Supporting_Failures.
- **Pair_Seconds**: For a Release_Pair, the whole number of seconds from the Release_Item `creationTimestamp` to the earliest Failure_Time among its Supporting_Failures.
- **Rollout_Window**: 600 seconds.
- **Ownership_Unestablished**: The state in which the Bundle has a `rollout` Evidence_Item that lists at least one ReplicaSet and no listed ReplicaSet owns the pod.
- **Testing_Entry**: The `@spectral/schema/testing` subpath export of `packages/schema`, which exposes the fast-check arbitraries.
- **Challenge_Removal**: A `missingEvidence` entry whose `reason` equals `REMOVED_REASON` from `packages/schema`.
- **Evidence_Challenge**: Removing one Evidence_Item from a Bundle with `withoutEvidence`.
- **Claim_Rank**: The ordering `absent` below `hypothesis` below `probable` below `confirmed`, where `absent` means the Findings contain no Claim with that ID.
- **Noise_Line**: A log line in a `current_logs` or `previous_logs` item that does not contain the text `kube-probe`.
- **Fixture_Bundles**: The JSON files in `fixtures/captured/`: `grimstone-payments-worker`, `grimstone-deleted-pod`, `probe-ghost`, `image-ghost`, `oom-ghost`. They contain synthetic demo data only.
- **Boundary_Test**: The test in `packages/classifier` that scans non-test source files for forbidden imports.

## Requirements

### Requirement 1: Findings contract

**User Story:** As a UI developer, I want one typed, validated output from the Classifier, so that the board can render a verdict, claims and gaps without guessing.

#### Acceptance Criteria

1. THE Classifier SHALL export `classify(bundle: EvidenceBundle): Findings` from `packages/classifier/src/index.ts`.
2. THE Classifier SHALL export a Zod schema `Findings` and its inferred type, whose `claims` field is an array of the `Claim` schema from `packages/schema`.
3. THE Classifier SHALL return a Findings object that passes the `Findings` schema.
4. THE Classifier SHALL set `verdict` to a Verdict whose length is at most `VERDICT_MAX_LENGTH` from `packages/schema`.
5. THE Classifier SHALL assign each Claim the ID of the Rule that produced it, so that a Rule produces at most one Claim per Bundle.
6. THE Classifier SHALL order `claims` by Level from `confirmed` to `hypothesis`, then by Claim `id` in ascending code-unit order.
7. THE Classifier SHALL NOT mutate the Bundle passed to `classify`.

### Requirement 2: Browser-safe purity

**User Story:** As a web developer, I want the Classifier to run in the browser, so that the hosted app can re-classify a challenged bundle with no backend.

#### Acceptance Criteria

1. THE Classifier SHALL import only from `@spectral/schema`, `zod`, and its own modules.
2. THE Classifier SHALL contain no import, `require` call or dynamic `import()` whose specifier starts with `node:` or names a Node.js built-in module.
3. THE Classifier SHALL contain no reference to `fetch`, `XMLHttpRequest`, `WebSocket`, `process` or `Buffer` in non-test source.
4. THE Classifier SHALL declare `@spectral/schema` and `zod` as its only runtime dependencies in `packages/classifier/package.json`.
5. THE Boundary_Test SHALL scan every non-test `.ts` file under `packages/classifier/src`, discovered at test time, and fail WHEN a file violates acceptance criteria 1 to 3.
6. WHEN the Boundary_Test is run against a sample source string that imports `node:fs`, THE Boundary_Test SHALL report a violation.

### Requirement 3: Citation validator in the schema package

**User Story:** As an investigator, I want a shared citation check, so that the Classifier and the Investigator enforce the same evidence rules.

#### Acceptance Criteria

1. THE `packages/schema` package SHALL export `validateCitations(bundle: EvidenceBundle, claims: readonly Claim[]): Citation_Result` and the types `Citation_Result` and `Citation_Issue` from `packages/schema/src/index.ts`.
2. WHEN every Citation of every Claim names an `evidenceId` present in the Bundle and has a Verbatim_Quote of that item, THE Citation_Validator SHALL return `{ ok: true }`.
3. IF a Citation names an `evidenceId` that is not in the Bundle, THEN THE Citation_Validator SHALL add a Citation_Issue with reason `unknown_evidence`.
4. IF a Citation names an existing `evidenceId` and its `quote` is not a Verbatim_Quote of that item, THEN THE Citation_Validator SHALL add a Citation_Issue with reason `quote_not_found`.
5. IF a Citation `quote` is an empty string, THEN THE Citation_Validator SHALL add a Citation_Issue with reason `quote_not_found`.
6. IF a Claim has zero Citations, THEN THE Citation_Validator SHALL add a Citation_Issue with reason `no_citations`.
7. THE Citation_Validator SHALL report every failing Citation across all Claims, in Claim order then Citation order, and SHALL NOT stop at the first failure.
8. THE Citation_Validator SHALL return a Citation_Result for every input, including empty `claims`, and SHALL NOT throw.
9. WHEN `claims` is empty, THE Citation_Validator SHALL return `{ ok: true }`.
10. THE Citation_Validator SHALL NOT mutate the Bundle or the Claims.
11. FOR ALL Bundles and quotes taken as a non-empty substring of an Evidence_Item `content`, THE Citation_Validator SHALL accept a Citation of that item with that quote.
12. FOR ALL Bundles and Citations where the quote is a Verbatim_Quote, applying `withoutEvidence` to the cited item SHALL make THE Citation_Validator report `unknown_evidence` for that Citation.

### Requirement 4: Citation integrity of every Claim

**User Story:** As an SRE, I want every claim to quote what the Classifier actually saw, so that I can trust the board.

#### Acceptance Criteria

1. THE Classifier SHALL give every Claim at least one Citation.
2. THE Classifier SHALL take each Citation `quote` from the raw `content` text of the cited Evidence_Item, and SHALL NOT build a quote from parsed values.
3. THE Classifier SHALL cite in each Claim only the Evidence_Items that the producing Rule read to reach that Claim's Level.
4. THE Classifier SHALL set each Claim `level` to `confirmed`, `probable` or `hypothesis`.
5. FOR ALL Bundles, THE Citation_Validator SHALL return `{ ok: true }` for the Claims returned by `classify`.
6. WHEN several Evidence_Items satisfy a Rule equally, THE Classifier SHALL cite the item whose `id` is first in ascending code-unit order, so that the choice does not depend on array position.

### Requirement 5: OOM rule

**User Story:** As an SRE, I want an OOM claim only when the evidence proves it, so that a bare exit code 137 is not presented as an out-of-memory kill.

#### Acceptance Criteria

1. WHEN a `container_status` item has a `terminated` block in `lastState` or `state` with `reason` equal to `OOMKilled`, THE Classifier SHALL produce a Claim with ID `oom`, Level `confirmed`, citing a Verbatim_Quote of that reason in that item.
2. WHEN a `container_status` item has a `terminated` block with `exitCode` equal to 137 and a `reason` other than `OOMKilled`, and no item satisfies acceptance criterion 1, THE Classifier SHALL produce a Claim with ID `oom`, Level `probable`, whose text states that the container was killed by SIGKILL and that OOM is not proven.
3. WHEN a `container_status` item has a `terminated` block with `exitCode` equal to 137 and no `reason`, and no item satisfies acceptance criterion 1, THE Classifier SHALL produce the same `probable` Claim as in acceptance criterion 2.
4. THE Classifier SHALL NOT produce a `confirmed` Claim with ID `oom` from an exit code alone.
5. WHEN a `terminated` block has `reason` equal to `OOMKilled` and `exitCode` other than 137, THE Classifier SHALL produce the `confirmed` Claim from acceptance criterion 1.
6. WHEN several `container_status` items support an `oom` Claim, THE Classifier SHALL set the Level to the highest Level that any one item supports.
7. THE Classifier SHALL treat a `container_status` item whose `content` is not valid JSON of the expected shape as containing no OOM evidence.

### Requirement 6: Liveness probe rule

**User Story:** As an SRE, I want to tell a probe kill from a probe symptom, so that I do not claim a kill the evidence does not show.

#### Acceptance Criteria

1. WHEN an `event` item has `reason` equal to `Unhealthy` and a `message` that starts with `Liveness probe failed`, and an `event` item has `reason` equal to `Killing`, THE Classifier SHALL produce a Claim with ID `probe`, Level `confirmed`, citing a Verbatim_Quote from each of those two items.
2. WHEN exactly one of the two events in acceptance criterion 1 is present, THE Classifier SHALL produce a Claim with ID `probe`, Level `probable`, whose text states that the liveness failure or the kill is not proven by the other half of the evidence.
3. WHEN a `current_logs` or `previous_logs` item contains a line that has the text `kube-probe` and an HTTP status of 404, THE Classifier SHALL produce a Claim with ID `probe`, Level `probable`, citing a Verbatim_Quote of such a line, whose text states that probes failed and that the kill itself is not proven.
4. WHEN several of acceptance criteria 1 to 3 apply, THE Classifier SHALL set the Claim Level to the highest Level among them and SHALL cite the items that produced that Level.
5. THE Classifier SHALL NOT count an `Unhealthy` event whose `message` starts with `Readiness probe failed` as a liveness failure.
6. THE Classifier SHALL NOT produce a `confirmed` Claim with ID `probe` from logs alone.
7. THE Classifier SHALL treat a `Killing` event whose `message` does not mention a failed liveness probe as insufficient for the Killing half of acceptance criterion 1.

### Requirement 7: Image pull rule

**User Story:** As an SRE, I want an image pull failure confirmed from the pull error itself, so that the board names the real reason.

#### Acceptance Criteria

1. WHEN a `container_status` item has a `waiting` block with `reason` equal to `ErrImagePull` or `ImagePullBackOff`, THE Classifier SHALL produce a Claim with ID `image`, Level `confirmed`, citing a Verbatim_Quote of that reason in that item.
2. WHEN an `event` item has a `message` that contains `Failed to pull image`, THE Classifier SHALL produce a Claim with ID `image`, Level `confirmed`, citing a Verbatim_Quote of that message text from that item.
3. WHEN both acceptance criteria 1 and 2 apply, THE Classifier SHALL cite one Citation for each.
4. THE Classifier SHALL produce no Claim with ID `image` WHEN neither acceptance criterion 1 nor 2 applies.
5. THE Classifier SHALL treat an `event` with `reason` equal to `Failed` and `message` of `Error: ErrImagePull` as supporting no `image` Claim.

### Requirement 8: Rollout correlation rule

**User Story:** As an SRE, I want to see which release owns the failing pod and which evidence shows the failures that followed it, without the board claiming the release caused the failure or blaming a release that does not own the pod.

#### Acceptance Criteria

1. WHEN at least one Release_Pair exists, THE Classifier SHALL produce a Claim with ID `rollout` and Level `probable`.
2. WHEN several Release_Pairs exist, THE Classifier SHALL select the Release_Pair whose Release_Item has the highest `revision`, and WHEN revisions are equal, the one whose ReplicaSet `name` is first in ascending code-unit order.
3. THE Classifier SHALL cite in the `rollout` Claim, from the `rollout` Evidence_Item, one Citation with a Verbatim_Quote of the selected Release_Item ReplicaSet `name` and one Citation with a Verbatim_Quote of the selected Release_Item `changeCause`, and SHALL cite one Citation with a Verbatim_Quote of the Failure_Time text for every Supporting_Failure of the selected Release_Pair, with the Supporting_Failure Citations ordered by Evidence_Item `id` in ascending code-unit order.
4. THE Classifier SHALL word the `rollout` Claim text as "failures followed" the `changeCause` value "within N seconds", where N is the Pair_Seconds of the selected Release_Pair, and SHALL NOT state that the release caused the failure.
5. THE Classifier SHALL NOT produce a `confirmed` Claim with ID `rollout`.
6. THE Classifier SHALL treat a Failure_Item whose Failure_Time is earlier than the Release_Item `creationTimestamp`, or more than the Rollout_Window after it, as not supporting that Release_Item, and SHALL treat a Failure_Item whose Failure_Time equals the `creationTimestamp` or equals the `creationTimestamp` plus the Rollout_Window as supporting it.
7. THE Classifier SHALL produce no `rollout` Claim WHEN no Release_Pair exists, including WHEN the Bundle has no `rollout` item, no Failure_Item, or no Release_Item.
8. WHEN an Evidence_Item that is neither the selected Release_Item's `rollout` item nor a Supporting_Failure of the selected Release_Pair is removed, THE Classifier SHALL keep the `rollout` Claim at Level `probable`, and SHALL NOT drop the Claim because of a Challenge_Removal of an unrelated `event` or `container_status` item.
9. WHEN a Supporting_Failure is removed and at least one Release_Pair remains, THE Classifier SHALL keep the `rollout` Claim at Level `probable`, with a cited failure set that no longer contains the removed item and a Pair_Seconds recomputed from the remaining Supporting_Failures.
10. WHEN the `rollout` item is removed, or WHEN no Release_Pair remains after removals, THE Classifier SHALL omit the `rollout` Claim.
11. IF a `rollout` item lists ReplicaSets and every `changeCause` is null, THEN THE Classifier SHALL add to `cannotEstablish` an entry stating that no release change cause was recorded.
12. THE Classifier SHALL list a missing `rollout` item in `cannotEstablish` under Requirement 11.
13. THE Classifier SHALL attribute a failure only to the release whose ReplicaSet is the Owning_ReplicaSet, and SHALL NOT attribute the failure of a pod to a ReplicaSet that does not own the pod, whatever that ReplicaSet's creation time, `revision` or `changeCause`.
14. IF Ownership_Unestablished applies, THEN THE Classifier SHALL produce no `rollout` Claim and SHALL add to `cannotEstablish` the entry `rollout ownership could not be established`.
15. WHEN the Owning_ReplicaSet exists and has a null `changeCause` or an unparseable `creationTimestamp`, THE Classifier SHALL produce no `rollout` Claim.

### Requirement 9: Node memory rule

**User Story:** As an SRE, I want node memory pressure ruled in or out, so that I can stop suspecting the node when it was healthy.

#### Acceptance Criteria

1. WHEN a `node_condition` item has a condition with `type` equal to `MemoryPressure` and `status` equal to `False`, THE Classifier SHALL produce a Claim with ID `node-memory`, Level `confirmed`, with text "node was not under memory pressure", citing a Condition_Quote of that condition.
2. WHEN a `node_condition` item has a condition with `type` equal to `MemoryPressure` and `status` equal to `True`, THE Classifier SHALL produce a Claim with ID `node-memory`, Level `probable`, whose text names node memory pressure as a contributing factor, citing a Condition_Quote of that condition.
3. IF two `node_condition` items disagree on `MemoryPressure`, THEN THE Classifier SHALL use the item with the first `id` in ascending code-unit order.
4. THE Classifier SHALL NOT map the `node-memory` Claim to a Verdict.
5. THE Classifier SHALL take the Condition_Quote from the raw `content` of the cited item as the substring that starts at the `"type": "MemoryPressure"` text and ends at the end of the `"status": "<value>"` text of the same condition object, so that the quote contains both `MemoryPressure` and its status.
6. THE Classifier SHALL NOT cite a quote for the `node-memory` Claim that consists of a status text alone, because a status text such as `"status": "False"` also matches other conditions in the same item.
7. WHEN the `node-memory` Claim is produced, THE Classifier SHALL give its Citation a `quote` that contains the text `MemoryPressure`.

### Requirement 10: Deleted pod rule

**User Story:** As an SRE, I want a deleted pod reported as deleted, with the list of what is lost, so that I do not chase evidence that no longer exists.

#### Acceptance Criteria

1. WHEN the Bundle `trigger` equals `pod_deleted`, THE Classifier SHALL set the Verdict candidate `DELETED` at Level `confirmed`.
2. WHEN the Bundle `trigger` equals `pod_deleted`, THE Classifier SHALL add to `cannotEstablish` one entry for each of the kinds `container_status`, `previous_logs`, `current_logs` and `pod_spec` that has no Evidence_Item in the Bundle, stating that the kind cannot be established without container evidence.
3. WHEN the Bundle `trigger` equals `pod_deleted` and the Bundle has no `container_status` item, THE Classifier SHALL add to `cannotEstablish` an entry stating that the termination reason and exit code cannot be established.
4. THE Classifier SHALL NOT produce a `confirmed` Claim with ID `oom` for a Bundle with no `container_status` item.
5. WHERE a Claim with ID `deleted` is produced, THE Classifier SHALL cite an Evidence_Item and a Verbatim_Quote that supports the Claim text.
6. IF no Evidence_Item contains text that states the pod no longer exists, THEN THE Classifier SHALL produce no Claim with ID `deleted`.

### Requirement 11: Missing evidence

**User Story:** As an investigator, I want gaps listed as facts, so that absence is visible and not silently ignored.

#### Acceptance Criteria

1. THE Classifier SHALL add to `cannotEstablish` one entry for each `missingEvidence` record whose `kind` is one of `container_status`, `event`, `previous_logs`, `current_logs`, `rollout`, `node_condition` or, WHEN the trigger is `pod_deleted`, `pod_spec`.
2. THE Classifier SHALL format each such entry as `<kind>: <reason>`, using the record `kind` and `reason` text unchanged.
3. THE Classifier SHALL include Challenge_Removal records in `cannotEstablish` under the same format.
4. THE Classifier SHALL remove duplicate entries and SHALL sort `cannotEstablish` in ascending code-unit order.
5. WHEN a Bundle has no `missingEvidence` records, no deleted-pod gaps, no Rule evaluation failure under Requirement 13 and no rollout note under Requirement 8, THE Classifier SHALL return an empty `cannotEstablish` array.
6. THE Classifier SHALL NOT add to `cannotEstablish` an entry for a `missingEvidence` record of kind `neighbor_pod`, or of kind `pod_spec` when the trigger is not `pod_deleted`.

### Requirement 12: Verdict derivation

**User Story:** As a board viewer, I want one short word that names the strongest finding, so that the next action is obvious.

#### Acceptance Criteria

1. THE Classifier SHALL derive the Verdict from the Category_Rule Claims and the `DELETED` candidate of Requirement 10, and SHALL ignore the `node-memory` Claim.
2. THE Classifier SHALL set the Verdict to the category of the entry with the highest Level.
3. WHEN several entries share the highest Level, THE Classifier SHALL choose by priority `OOM`, then `IMAGE`, then `PROBE`, then `DELETED`, then `ROLLOUT`.
4. IF no entry has a Level above `hypothesis`, THEN THE Classifier SHALL set the Verdict to `UNKNOWN`.
5. THE Classifier SHALL derive the Verdict only from Claims and the `trigger`, and SHALL NOT depend on the order of `evidence` or `missingEvidence`.

### Requirement 13: Tolerance of arbitrary valid bundles

**User Story:** As a developer, I want the Classifier to survive any valid Bundle, so that the Evidence Challenge never crashes the board.

#### Acceptance Criteria

1. THE Classifier SHALL return Findings for every Bundle that passes `parseBundle`, and SHALL NOT throw.
2. THE Classifier SHALL parse the `content` of `container_status`, `event`, `rollout` and `node_condition` items with Zod schemas defined in `packages/classifier`.
3. IF the `content` of an item does not parse as the shape a Rule expects, THEN THE Classifier SHALL treat that item as supplying no evidence to that Rule and SHALL continue with the other items.
4. WHEN a Bundle has no Evidence_Items, THE Classifier SHALL return Verdict `UNKNOWN`, an empty `claims` array, and a `cannotEstablish` array built under Requirement 11.
5. THE Classifier SHALL read timestamps only from absolute ISO 8601 UTC strings and SHALL ignore a timestamp that does not parse.
6. THE Classifier SHALL evaluate each Rule in isolation from the other Rules, so that the failure of one Rule does not affect the output of another Rule.
7. IF a Rule throws during evaluation, THEN THE Classifier SHALL drop all output of that Rule, keep the output of every other Rule, and add to `cannotEstablish` the entry `rule <name> could not be evaluated`, where `<name>` is the Rule ID (`oom`, `probe`, `image`, `rollout`, `node-memory` or `deleted`).
8. IF the `deleted` Rule throws during evaluation, THEN THE Classifier SHALL also drop the `DELETED` Verdict candidate of Requirement 10.1.
9. FOR ALL Bundles that pass `parseBundle`, THE Classifier SHALL NOT add an entry that ends with `could not be evaluated` to `cannotEstablish`.
10. THE Classifier SHALL keep `classify` and `Findings` as its only public exports, and SHALL expose no means of replacing Rules through the public API.

### Requirement 14: Determinism and order independence

**User Story:** As a developer, I want the same bundle to always give the same answer, so that replayed answers match.

#### Acceptance Criteria

1. FOR ALL Bundles, calling `classify` twice on structurally equal Bundles SHALL return structurally equal Findings.
2. FOR ALL Bundles, reordering the `evidence` array SHALL NOT change the Findings.
3. FOR ALL Bundles, reordering the `missingEvidence` array SHALL NOT change the Findings.
4. FOR ALL Bundles, appending Noise_Lines to a log item SHALL NOT change the Verdict.
5. THE Classifier SHALL contain no use of the current time, randomness, or locale-dependent comparison.

### Requirement 15: Evidence Challenge monotonicity

**User Story:** As an SRE, I want removing evidence to only ever lower certainty, so that the Evidence Challenge is honest.

#### Acceptance Criteria

1. FOR ALL Bundles and Evidence_Item IDs in the Bundle, THE Claim_Rank of every Claim ID in the Findings for `withoutEvidence(bundle, id)` SHALL be no higher than its Claim_Rank in the Findings for the Bundle.
2. FOR ALL Bundles and Evidence_Item IDs in the Bundle, THE Classifier SHALL NOT produce in the challenged Findings a Claim ID that is absent from the original Findings.
3. WHEN an Evidence_Item is removed, THE Classifier SHALL list its kind and the Challenge_Removal reason in `cannotEstablish` under Requirement 11 WHEN that kind is one that Requirement 11 includes.
4. WHEN the only Evidence_Items supporting a Claim are removed, THE Classifier SHALL omit that Claim from the Findings.
5. FOR ALL Bundles, THE Classifier SHALL produce no Rule result whose Level depends on the absence of an Evidence_Item.
6. FOR ALL Bundles and Evidence_Item IDs in the Bundle, a `rollout` Claim that is present in the Findings for `withoutEvidence(bundle, id)` SHALL have Level `probable`, and a `rollout` Claim that disappears SHALL count as lowered.
7. FOR ALL Bundles and Evidence_Item IDs in the Bundle, THE set of Evidence_Item IDs cited by the `rollout` Claim of the challenged Findings SHALL NOT contain the removed ID.

### Requirement 16: Fixture expectations

**User Story:** As a maintainer, I want the real demo bundles to pin the Classifier's behavior, so that demo answers stay stable.

#### Acceptance Criteria

1. WHEN `classify` runs on `grimstone-payments-worker`, THE Classifier SHALL return Verdict `OOM`, a `confirmed` Claim `oom`, a `probable` Claim `rollout` whose text is "failures followed release v2.4.0 within 33 seconds", that cites E009 (quoting the owning ReplicaSet `payments-worker-744897fb67` and its `changeCause`), E001, E006 and E007, and that does not quote ReplicaSet `payments-worker-df9bb4dff`, a `confirmed` Claim `node-memory` that cites E010 with a Condition_Quote that contains `MemoryPressure` and `"status": "False"`, no `probe` Claim, and a `cannotEstablish` entry for each of `current_logs` and `previous_logs`.
2. WHEN `classify` runs on `grimstone-deleted-pod`, THE Classifier SHALL return Verdict `DELETED`, no `oom` Claim, a `probable` Claim `rollout` whose text is "failures followed release v2.4.0 within 0 seconds" and that cites E007 (quoting the owning ReplicaSet `payments-worker-744897fb67`, derived from the pod name `payments-worker-744897fb67-p29tq`, and its `changeCause`), E005 and E006, no `rollout ownership could not be established` entry, and `cannotEstablish` entries for `container_status`, `current_logs`, `previous_logs`, `pod_spec` and `node_condition`.
3. WHEN `classify` runs on `probe-ghost`, THE Classifier SHALL return Verdict `PROBE`, a `confirmed` Claim `probe`, no `rollout` Claim, and a `cannotEstablish` entry for `rollout`.
4. WHEN `withoutEvidence` removes both the `Unhealthy` event and the `Killing` event from `probe-ghost`, THE Classifier SHALL return a `probable` Claim `probe` citing a `kube-probe` log line.
5. WHEN `classify` runs on `image-ghost`, THE Classifier SHALL return Verdict `IMAGE` and a `confirmed` Claim `image`.
6. WHEN `classify` runs on `oom-ghost`, THE Classifier SHALL return Verdict `OOM` and a `confirmed` Claim `oom`.
7. FOR ALL Fixture_Bundles, THE Citation_Validator SHALL return `{ ok: true }` for the Claims returned by `classify`.
8. THE fixture tests SHALL load the Fixture_Bundles with `parseBundle` and fail IF a fixture does not parse.
9. WHEN `withoutEvidence` removes E006 from `grimstone-deleted-pod`, THE Classifier SHALL return a `probable` Claim `rollout` citing E007 and E005 and not E006, with text "failures followed release v2.4.0 within 0 seconds".
10. WHEN `withoutEvidence` removes E006 from `grimstone-payments-worker`, THE Classifier SHALL keep a `probable` Claim `rollout` citing E001 and E007, with text "failures followed release v2.4.0 within 35 seconds".
11. WHEN `withoutEvidence` removes E005 from `grimstone-deleted-pod`, THE Classifier SHALL return a `probable` Claim `rollout` citing E007 and E006 and not E005, with text "failures followed release v2.4.0 within 2 seconds".
12. WHEN `withoutEvidence` removes both E005 and E006 from `grimstone-deleted-pod`, THE Classifier SHALL return no `rollout` Claim, because no Supporting_Failure remains.
13. IF the content of a Fixture_Bundle contradicts acceptance criteria 1 to 6, THEN THE fixture tests SHALL use the expectation that the content supports, and the contradiction and the adjusted expectation SHALL be recorded in `docs/kiro-journal.md`.

### Requirement 17: Property-based test coverage

**User Story:** As a maintainer, I want property tests that exercise the rules, so that the evidence guarantees hold beyond the fixtures.

#### Acceptance Criteria

1. THE Classifier test suite SHALL use Vitest and fast-check, with at least 100 runs per property, and the property tests and fixture tests SHALL be required deliverables.
2. THE Classifier test suite SHALL include a property that every Claim returned by `classify` passes the Citation_Validator, for generated Bundles.
3. THE Classifier test suite SHALL include a property for monotonicity as stated in Requirement 15, for generated Bundles and generated Evidence_Item IDs.
4. THE Classifier test suite SHALL include properties for determinism, evidence reordering and Noise_Line insertion as stated in Requirement 14.
5. THE Classifier test suite SHALL include a property that `classify` does not throw for generated Bundles and that no `cannotEstablish` entry ends with `could not be evaluated` for generated Bundles.
6. THE Classifier test suite SHALL import its Bundle generators from the Testing_Entry, extend them locally only where needed, and generate Bundles whose items include OOM, 137, liveness event, Killing event, `kube-probe` 404 log, image pull, rollout, and node condition content, and rollout items with an owning ReplicaSet, decoy ReplicaSets that do not own the pod, and ReplicaSet timestamps before, at, and after generated Warning events, together with pod ownership information (`pod.ownerReferences`, or a pod name with the ReplicaSet prefix for a `pod_deleted` trigger), so that Rules fire in the generated cases.
7. THE Classifier test suite SHALL assert that at least one generated case in each property produces a non-empty `claims` array.
8. THE Classifier test suite SHALL include a property that the `rollout` Claim, WHEN present, has Level `probable`, cites only existing Evidence_Items, and states a Pair_Seconds equal to the difference between the cited release creation and the earliest cited Failure_Time.
9. THE `packages/schema` test suite SHALL include the properties of Requirement 3 acceptance criteria 11 and 12 and a property that a quote altered by one appended character yields `quote_not_found`.
10. THE Classifier test suite SHALL include a property that, FOR ALL generated Bundles, the release named in the `rollout` Claim, WHEN present, is the Owning_ReplicaSet, and never a decoy ReplicaSet.
11. THE Classifier test suite SHALL include a unit test that injects a throwing Rule through an internal, non-exported entry point and verifies Requirement 13 acceptance criteria 6 to 8.
12. THE Classifier test suite SHALL include a test that the `node-memory` Claim quote contains `MemoryPressure`, and a check that the Claim passes the Citation_Validator, for the `grimstone-payments-worker` fixture and for generated `node_condition` items that hold several conditions.

### Requirement 18: Package layout and conventions

**User Story:** As a maintainer, I want the package to match the workspace conventions, so that it builds and tests like the others.

#### Acceptance Criteria

1. THE Classifier SHALL live in `packages/classifier` as an ES module named `@spectral/classifier`, built with the same `tsconfig` and `vitest` setup as `packages/schema`.
2. THE Classifier SHALL compile with TypeScript strict mode.
3. THE Classifier SHALL export its public API only from `packages/classifier/src/index.ts`.
4. THE Classifier SHALL keep each test file next to the source file it covers.
5. THE Classifier SHALL NOT redefine any type or schema that `packages/schema` exports.
6. THE Classifier SHALL NOT read, print or log raw Secret data or environment values.
7. THE fixture tests SHALL read only the synthetic Fixture_Bundles and SHALL NOT read `.env` or any `.env.*` file.

### Requirement 19: Shared test arbitraries in the schema package

**User Story:** As a maintainer, I want one set of generators, so that the Classifier tests do not duplicate the schema package's test code.

#### Acceptance Criteria

1. THE `packages/schema/package.json` SHALL declare an `exports` entry `./testing` that exposes the Testing_Entry, with `types` and `default` conditions, alongside the existing `.` entry.
2. THE Testing_Entry SHALL export the arbitraries from `packages/schema/src/arbitraries.ts`, including `validBundleArb`.
3. THE `packages/schema/src/index.ts` SHALL NOT re-export any arbitrary or any `fast-check` symbol.
4. THE `packages/schema` build SHALL emit the Testing_Entry files, so that `@spectral/schema/testing` resolves from `packages/classifier`.
5. THE `packages/schema` package SHALL declare `fast-check` as a peer dependency, and THE `packages/classifier` package SHALL declare `fast-check` as a dev dependency.
6. THE Testing_Entry SHALL provide arbitraries that generate `container_status` items with `OOMKilled` and exit code 137 terminated blocks, `event` items for liveness `Unhealthy`, readiness `Unhealthy`, `Killing` and `Failed to pull image`, `kube-probe` 404 log items, `rollout` items with ReplicaSets, and `node_condition` items with `MemoryPressure`, each with raw `content` that is valid for its kind.
7. THE Boundary_Test SHALL exclude test files from its scan, so that test files may import the Testing_Entry.
8. THE `packages/classifier/package.json` SHALL be the only workspace file added for the Classifier, because `pnpm-workspace.yaml` already includes `packages/*`.
