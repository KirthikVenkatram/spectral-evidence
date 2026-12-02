# Implementation Plan: Classifier

## Overview

Implementation is in TypeScript (strict mode), as used by the design. Work proceeds in this order:

1. Schema additions that the Classifier depends on: `validateCitations` and the `@spectral/schema/testing` subpath.
2. The `packages/classifier` scaffold, then each Rule with its tests.
3. Verdict, `cannotEstablish`, and the `classify` orchestration.
4. Property tests, fixture tests, and the journal note.

All test tasks are required deliverables (Requirement 17.1). None are optional. Use pnpm only. Never read `.env` or `.env.*` files (Requirement 18.7).

## Tasks

- [x] 1. Add the citation validator to `packages/schema`
  - [x] 1.1 Implement `validateCitations` and export it
    - Create `packages/schema/src/citations.ts` with `CitationIssue`, `CitationResult` and `validateCitations(bundle, claims)`, as in the design.
    - Use a plain, case-sensitive `includes` check. Treat an empty quote as `quote_not_found`.
    - Report issues in claim order, then citation order. Do not stop at the first failure. Do not mutate inputs.
    - Export `validateCitations`, `CitationResult` and `CitationIssue` from `packages/schema/src/index.ts`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [x] 1.2 Write unit tests for `validateCitations`
    - Create `packages/schema/src/citations.test.ts`.
    - Cover `unknown_evidence`, `quote_not_found`, empty quote, `no_citations`, multiple issues in claim-then-citation order, empty `claims`, and non-mutation of inputs.
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 3.10_

  - [x] 1.3 Write property tests for `validateCitations`
    - Create `packages/schema/src/citations.property.test.ts` using `validBundleArb`, with at least 100 runs each.
    - **Schema citation property A: any non-empty substring of an item's content is accepted as a quote.**
    - **Schema citation property B: `withoutEvidence` on a cited item yields `unknown_evidence` for that citation.**
    - **Schema citation property C: appending one character to a valid quote yields `quote_not_found`.**
    - **Validates: Requirements 3.11, 3.12, 17.9**

- [x] 2. Publish the `@spectral/schema/testing` subpath
  - [x] 2.1 Add the testing entry, build config and peer dependency
    - Create `packages/schema/src/testing.ts` containing `export * from "./arbitraries.js";`.
    - In `packages/schema/package.json`, add the `./testing` export with `types` and `default` conditions beside `.`. Add `fast-check` as an optional peer dependency (`peerDependencies` plus `peerDependenciesMeta`) and keep it in `devDependencies`.
    - In `packages/schema/tsconfig.build.json`, remove the exclude of `src/arbitraries.ts`. Keep test files and `src/test-helpers.ts` excluded.
    - Do not re-export arbitraries or `fast-check` from `packages/schema/src/index.ts`.
    - Run `pnpm --filter @spectral/schema build` and confirm `dist/testing.js`, `dist/testing.d.ts`, `dist/arbitraries.js` and `dist/arbitraries.d.ts` exist.
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5_

  - [x] 2.2 Add forced-content arbitraries to `packages/schema/src/arbitraries.ts`
    - Add arbitraries that generate valid raw `content` for these cases: `container_status` with `OOMKilled` and with exit code 137 (with and without `reason`), `terminated` and `waiting` blocks, `event` items for liveness `Unhealthy`, readiness `Unhealthy`, `Killing` and `Failed to pull image`, log items with `kube-probe` 404 lines and noise lines, `rollout` items with ReplicaSets (including null `changeCause`), and `node_condition` items with `MemoryPressure` set to `True` and `False`.
    - Generate rollout ReplicaSet timestamps before and after generated Warning events, so the rollout Rule fires in generated cases.
    - Keep them exported through `testing.ts` only.
    - _Requirements: 19.2, 19.6, 17.6_

- [x] 3. Checkpoint - Ensure all tests pass
  - Run `pnpm --filter @spectral/schema test --run` and the schema typecheck. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Scaffold `packages/classifier`
  - [x] 4.1 Create package files
    - Create `packages/classifier/package.json` as in the design. Runtime dependencies are only `@spectral/schema` and `zod`. `fast-check` is a dev dependency.
    - Copy `tsconfig.json`, `tsconfig.build.json` and `vitest.config.ts` from `packages/schema`. Set the build `exclude` to `["src/**/*.test.ts", "src/**/*.property.test.ts"]`.
    - Run `pnpm install` at the workspace root.
    - Do not add other workspace files, because `pnpm-workspace.yaml` already includes `packages/*`.
    - _Requirements: 2.4, 18.1, 18.2, 19.5, 19.8_

  - [x] 4.2 Implement shared internals
    - Create `src/time.ts` with `parseIso`, which accepts only strict ISO-8601 UTC strings and returns `undefined` otherwise.
    - Create `src/content/containerStatus.ts`, `event.ts`, `rollout.ts` and `nodeCondition.ts`. Each holds a Zod `looseObject` schema and a `safeParseX(content)` wrapper that returns `undefined` on invalid JSON or shape mismatch.
    - Create `src/rules/types.ts` with `RuleId`, `RuleResult` and the deleted Rule's result shape (`claim?` plus `verdictCandidate`).
    - Create `src/findings.ts` with the `Findings` Zod schema (importing `Claim` and `VERDICT_MAX_LENGTH` from `@spectral/schema`) and its type.
    - Create a stub `src/index.ts` that exports `Findings` so the package builds.
    - _Requirements: 1.2, 1.3, 1.4, 13.2, 13.3, 13.5, 18.5_

  - [x] 4.3 Write the Boundary_Test
    - Create `src/boundary.test.ts`, modelled on `packages/collector/src/boundary.test.ts`.
    - Discover non-test `.ts` files under `src` at test time. Exclude `*.test.ts` and `*.property.test.ts`.
    - Fail on imports other than `@spectral/schema`, `zod` or relative modules, on `node:` or Node built-in specifiers (static, `require`, dynamic `import()`), and on references to `fetch`, `XMLHttpRequest`, `WebSocket`, `process` or `Buffer`.
    - Add a unit case that feeds a sample source string importing `node:fs` and expects a violation.
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 19.7_

  - [x] 4.4 Write unit tests for `time.ts` and the content parsers
    - Create `src/time.test.ts` and `src/content/*.test.ts`.
    - Cover valid input, invalid JSON, wrong shapes, extra fields, and non-ISO or non-UTC timestamps.
    - _Requirements: 13.2, 13.3, 13.5_

- [x] 5. Implement the Rules
  - [x] 5.1 Implement the `oom` Rule
    - Create `src/rules/oom.ts`. Check `lastState.terminated` and `state.terminated` on `container_status` items.
    - `reason === "OOMKilled"` gives `confirmed`, even when the exit code is not 137. Exit code 137 with no reason or another reason gives `probable`, with text that says SIGKILL and that OOM is not proven.
    - Use the highest Level across items. Cite the item with the first `id` in code-unit order. Take the quote from raw content. Skip items that fail to parse.
    - _Requirements: 4.2, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 10.4_

  - [x] 5.2 Write unit tests for the `oom` Rule
    - Create `src/rules/oom.test.ts`. Cover `OOMKilled` in `lastState` and in `state`, bare 137 with and without reason, `OOMKilled` with another exit code, multiple items, tie-break by `id`, malformed content, and no `container_status` item.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 10.4_

  - [x] 5.3 Implement the `probe` Rule
    - Create `src/rules/probe.ts`. Detect a liveness `Unhealthy` event (message starts with `Liveness probe failed`; exclude `Readiness probe failed`) and a `Killing` event whose message mentions the failed liveness probe. Detect `kube-probe` lines with HTTP status 404 in `current_logs` and `previous_logs`.
    - Both events give `confirmed`. Exactly one gives `probable`. Logs alone give `probable`, never `confirmed`. When several apply, use the highest Level and cite the items that produced it.
    - _Requirements: 4.2, 4.3, 4.6, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x] 5.4 Write unit tests for the `probe` Rule
    - Create `src/rules/probe.test.ts`. Cover both events, one event only, readiness `Unhealthy` ignored, `Killing` without a liveness mention, `kube-probe` 404 logs only, combined cases, and malformed content.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x] 5.5 Implement the `image` Rule
    - Create `src/rules/image.ts`. Match `waiting.reason` of `ErrImagePull` or `ImagePullBackOff` in `container_status` items, and `event` messages containing `Failed to pull image`.
    - Cite both kinds when both are present. Ignore an event with `reason: "Failed"` and message `Error: ErrImagePull`. Return `undefined` when nothing matches.
    - _Requirements: 4.2, 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 5.6 Write unit tests for the `image` Rule
    - Create `src/rules/image.test.ts`. Cover waiting-reason only, event only, both, neither, and the `Failed` / `Error: ErrImagePull` event.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 5.7 Implement the `rollout` Rule
    - Create `src/rules/rollout.ts` with `ROLLOUT_WINDOW_SECONDS = 600`.
    - Build Release_Items from ReplicaSets that have a non-null `changeCause` and a parseable `creationTimestamp`. Build Failure_Items from `Warning` events with a parseable `firstTimestamp` and from non-zero terminated `container_status` blocks with a parseable `finishedAt`.
    - Supporting_Failures are failures strictly after the release time and at most 600 seconds later. Release_Pairs need at least one Supporting_Failure.
    - Select the pair with the highest `revision`, with ties broken by ReplicaSet `name`. Compute Pair_Seconds in whole seconds from the release time to the earliest Supporting_Failure.
    - Cite the `changeCause` entry plus each Supporting_Failure's Failure_Time text, ordered by Evidence_Item `id`. Level is always `probable`. Text is `failures followed ${changeCause} within ${N} seconds`.
    - Recompute from the live bundle on each call. Also return a side value that signals "no release change cause recorded" when every `changeCause` is null.
    - _Requirements: 4.2, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 15.6, 15.7_

  - [x] 5.8 Write unit tests for the `rollout` Rule
    - Create `src/rules/rollout.test.ts`. Cover failures at, before, and after the 600-second boundary, no `rollout` item, all-null `changeCause`, multiple release pairs and revision tie-break, removal of a Supporting_Failure (Pair_Seconds recomputed), removal of an unrelated item, and removal of the `rollout` item.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11_

  - [x] 5.9 Write property test for rollout monotonicity and citation hygiene
    - Create `src/rules/rollout.property.test.ts`.
    - **Property 7: Rollout claim monotonicity and citation hygiene under challenge**
    - **Validates: Requirements 15.6, 15.7, 8.9, 8.10**

  - [x] 5.10 Write property test for rollout arithmetic
    - Add to `src/rules/rollout.property.test.ts`.
    - **Property 8: Rollout claim arithmetic**
    - **Validates: Requirements 8.3, 8.4, 17.8**

  - [x] 5.11 Implement the `node-memory` Rule
    - Create `src/rules/nodeMemory.ts`. Read the `MemoryPressure` condition from `node_condition` items. `False` gives `confirmed` with text "node was not under memory pressure". `True` gives `probable` and names node memory pressure as a contributing factor.
    - On disagreement, use the item with the first `id`. Set no `category`.
    - _Requirements: 4.2, 4.6, 9.1, 9.2, 9.3, 9.4_

  - [x] 5.12 Write unit tests for the `node-memory` Rule
    - Create `src/rules/nodeMemory.test.ts`. Cover `False`, `True`, disagreement between items, no condition, malformed content, and that no category is set.
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [x] 5.13 Implement the `deleted` Rule
    - Create `src/rules/deleted.ts` returning `{ claim?, verdictCandidate }`. `verdictCandidate` is true whenever `trigger === "pod_deleted"`, at Level `confirmed`.
    - Produce a `deleted` Claim only when an Evidence_Item contains text that states the pod no longer exists. Cite that item with a verbatim quote. Otherwise produce no Claim.
    - _Requirements: 10.1, 10.5, 10.6_

  - [x] 5.14 Write unit tests for the `deleted` Rule
    - Create `src/rules/deleted.test.ts`. Cover a deleted trigger with and without supporting text, and a non-deleted trigger.
    - _Requirements: 10.1, 10.5, 10.6_

- [x] 6. Implement verdict and cannotEstablish
  - [x] 6.1 Implement `deriveVerdict`
    - Create `src/verdict.ts`. Candidates are the Category_Rule Claims plus the `DELETED` candidate. Ignore `node-memory`.
    - Choose the highest Level. Break ties by priority OOM, IMAGE, PROBE, DELETED, ROLLOUT. Return `UNKNOWN` when there are no candidates or none is above `hypothesis`.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5_

  - [x] 6.2 Write unit tests for `deriveVerdict`
    - Create `src/verdict.test.ts`. Cover the full priority table, level precedence, `node-memory` ignored, `DELETED` without a Claim, and `UNKNOWN`.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5_

  - [x] 6.3 Implement `buildCannotEstablish`
    - Create `src/cannotEstablish.ts`. Include `missingEvidence` records whose kind is in the allow-list (`pod_spec` only when the trigger is `pod_deleted`), formatted `<kind>: <reason>`. Include Challenge_Removal records. Exclude `neighbor_pod`.
    - For `pod_deleted`, add one entry for each missing `container_status`, `previous_logs`, `current_logs` and `pod_spec` kind, plus an entry that the termination reason and exit code cannot be established when `container_status` is absent.
    - Fold in the rollout side value for "no release change cause recorded". Dedupe and sort in ascending code-unit order.
    - _Requirements: 8.11, 8.12, 10.2, 10.3, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 15.3_

  - [x] 6.4 Write unit tests for `buildCannotEstablish`
    - Create `src/cannotEstablish.test.ts`. Cover the format, allow-list, `neighbor_pod` and non-deleted `pod_spec` exclusion, Challenge_Removal entries, deleted-pod gaps, dedupe, sort, and an empty result.
    - _Requirements: 10.2, 10.3, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

- [x] 7. Wire `classify` and the public API
  - [x] 7.1 Implement `classify` and finalize `index.ts`
    - Create `src/classify.ts`. Run all six Rules independently on the bundle. Build Claims with the Rule id as Claim `id`. Derive the Verdict and `cannotEstablish`. Sort Claims by Level, then `id`. Validate the result with `Findings.parse`. Never mutate the bundle.
    - Export only `classify`, `Findings` and its type from `src/index.ts`.
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 13.1, 13.4, 14.5, 18.3_

  - [x] 7.2 Write unit tests for `classify`
    - Create `src/classify.test.ts` and `src/index.test.ts`. Cover the empty bundle (verdict `UNKNOWN`, no Claims), claim ordering, non-mutation (deep-freeze the input), the public export surface, and malformed content.
    - _Requirements: 1.1, 1.3, 1.5, 1.6, 1.7, 13.1, 13.4, 18.3_

- [x] 8. Checkpoint - Ensure all tests pass
  - Run `pnpm --filter @spectral/classifier test --run` and typecheck. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Property tests and fixture tests
  - [x] 9.1 Add local generator helpers
    - Create `src/test-arbitraries.ts`. Extend `validBundleArb` imported from `@spectral/schema/testing` so that bundles include OOM, 137, liveness, Killing, `kube-probe` 404, image pull, rollout and node-condition items, so Rules fire.
    - Add a helper that asserts at least one generated case in a property has a non-empty `claims` array.
    - Make sure the file is excluded from the build and from the Boundary_Test scan, or named so that it is treated as test code.
    - _Requirements: 17.6, 17.7, 19.7_

  - [x] 9.2 Write property test for never throwing
    - Create `src/classify.property.test.ts`, with at least 100 runs.
    - **Property 1: Classify never throws**
    - **Validates: Requirements 13.1, 17.5**

  - [x] 9.3 Write property test for citation validity
    - Add to `src/classify.property.test.ts`.
    - **Property 2: Findings claims always validate against the Citation_Validator**
    - **Validates: Requirements 4.5, 17.2**

  - [x] 9.4 Write property test for determinism
    - Add to `src/classify.property.test.ts`.
    - **Property 3: Determinism**
    - **Validates: Requirements 14.1**

  - [x] 9.5 Write property test for order independence
    - Add to `src/classify.property.test.ts`.
    - **Property 4: Evidence-order independence**
    - **Validates: Requirements 14.2, 14.3**

  - [x] 9.6 Write property test for noise-line invariance
    - Add to `src/classify.property.test.ts`.
    - **Property 5: Noise-line invariance**
    - **Validates: Requirements 14.4**

  - [x] 9.7 Write property test for Evidence Challenge monotonicity
    - Create `src/challenge.property.test.ts`. Use `withoutEvidence` from `@spectral/schema` and Claim_Rank ordering.
    - **Property 6: Evidence Challenge never raises certainty**
    - **Validates: Requirements 15.1, 15.2**

  - [x] 9.8 Write fixture tests
    - Create `src/fixtures.test.ts`. Load the five `fixtures/captured/*.json` bundles with `parseBundle` and fail if any does not parse. Do not read `.env` or `.env.*` files.
    - Assert the expectations of Requirement 16.1 to 16.6, plus the `withoutEvidence` scenarios in 16.4, 16.9 and 16.10. Assert that `validateCitations` returns `{ ok: true }` for every fixture (16.7).
    - Where fixture content contradicts a stated expectation, assert what the content supports and list each contradiction for the journal task.
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 16.11, 18.7_

- [x] 10. Record fixture contradictions in the journal
  - Append a dated entry to `docs/kiro-journal.md` that covers the classifier work: the schema additions, the testing subpath, and the Rule design decisions.
  - Record every contradiction found by the fixture tests, with the expectation that was adjusted, as required by Requirement 16.11. If there are none, say so in the entry.
  - Do not include secrets or real cluster data.
  - _Requirements: 16.11_

- [x] 11. Final checkpoint - Ensure all tests pass
  - Run `pnpm -r build`, `pnpm -r typecheck` and `pnpm -r test --run`. Ensure all tests pass, ask the user if questions arise.

- [x] 12. Rollout ownership pairing
  - [x] 12.1 Update the schema testing arbitraries for ownership and decoys, and their tests
    - In `packages/schema/src/arbitraries.ts` (exported through `testing.ts` only), add a rollout scenario arbitrary (`rolloutScenarioArb`) that generates ownership information: an owning ReplicaSet named `<app>-<hash>`, a pod named `<owning name>-<id>`, and either `pod.ownerReferences` with a `ReplicaSet` entry, or, with trigger `pod_deleted`, empty `ownerReferences` so only the pod-name prefix identifies the owner.
    - Generate decoy ReplicaSets with distinct names that do not own the pod, and with arbitrary `revision`, `changeCause` and `creationTimestamp` (earlier, later and higher revision than the owner, with failures inside their windows).
    - Generate Warning events and terminated `container_status` items at offsets of -1, 0, 600 and 601 seconds from the owner's `creationTimestamp`, plus an "unowned" variant where no listed ReplicaSet owns the pod. Return a descriptor `{ owner, decoys, ownership }`.
    - Extend the local helpers in `packages/classifier/src/test-arbitraries.ts` so that the `validBundleArb` extensions use the scenario.
    - Add or update tests next to `arbitraries.ts` that check generated bundles pass `parseBundle`, that the owner is never among the decoys, and that the decoys never match the pod name.
    - _Requirements: 8.13, 17.6, 19.2, 19.6_

  - [x] 12.2 Implement ownership in `rules/rollout.ts` and the `classify` wiring
    - Make the rollout Rule read `bundle.pod.ownerReferences`, `bundle.pod.name` and `bundle.trigger`, as well as the `rollout` item. Add `ownerNames(bundle)` and the pod-name prefix match (`pod.name` starts with `R + "-"` and the rest is non-empty with no `-`), used only for `pod_deleted` with no `ReplicaSet` owner reference.
    - Only the Owning_ReplicaSet can be a Release_Item. Make the window inclusive at both ends (`creation <= Failure_Time <= creation + 600`).
    - Build the Claim with a Citation quoting the owning ReplicaSet `name` and one quoting the `changeCause`, both in the `rollout` item, then one Citation per Supporting_Failure ordered by `id`. Keep the text `failures followed ${changeCause} within ${N} seconds`.
    - When the `rollout` item lists ReplicaSets and none owns the pod, return no Claim and the note `rollout ownership could not be established`. Keep the "no release change cause recorded" note.
    - Fold the new note into `buildCannotEstablish` through the existing rollout side value, and update the `classify.ts` wiring so the Rule receives the whole bundle.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.10, 8.11, 8.13, 8.14, 8.15, 11.5, 13.5_

  - [x] 12.3 Update the rollout unit tests
    - Update `src/rules/rollout.test.ts` and the affected `src/cannotEstablish.test.ts` cases.
    - Cover ownership from `ownerReferences`, ownership from the pod-name prefix for `pod_deleted`, a decoy ReplicaSet with an earlier creation and a higher revision that is never used, unestablished ownership (note, no Claim), an owner with null `changeCause`, and failures at `creation - 1`, `creation`, `creation + 600` and `creation + 601`.
    - Check that the first Citation quotes the owning ReplicaSet name and that no decoy name is quoted.
    - _Requirements: 8.2, 8.3, 8.4, 8.6, 8.9, 8.10, 8.11, 8.13, 8.14, 8.15_

  - [x] 12.4 Update the rollout property tests and add Property 9
    - In `src/rules/rollout.property.test.ts`, update Property 7 (add: ownership is unchanged by removal, and removing an unrelated item keeps the Claim) and Property 8 (add: the inclusive window, `0 <= d <= 600`). Use `rolloutScenarioArb`.
    - Add a test for Property 9, covering decoys and the unestablished-ownership case.
    - Keep at least 100 runs per property, and tag each property with a `// Feature: classifier, Property N: ...` comment.
    - **Property 7: Rollout claim monotonicity and citation hygiene under challenge**
    - **Property 8: Rollout claim arithmetic and window**
    - **Property 9: Rollout claim names the owning ReplicaSet**
    - **Validates: Requirements 8.3, 8.4, 8.6, 8.8, 8.9, 8.10, 8.13, 8.14, 15.6, 15.7, 17.8, 17.10**

  - [x] 12.5 Update the fixture tests and the journal
    - In `src/fixtures.test.ts`, assert Requirement 16.1, 16.2, 16.9, 16.10, 16.11 and 16.12 for `grimstone-payments-worker` and `grimstone-deleted-pod`, as in the design table: payments-worker "within 33 seconds" citing E009, E001, E006, E007, and "within 35 seconds" without E006; deleted-pod "within 0 seconds" citing E007, E005, E006, then without E006 (E007, E005, 0 seconds), without E005 (E007, E006, 2 seconds), and without both (no `rollout` Claim). Assert that `payments-worker-df9bb4dff` is never quoted and that no ownership note appears.
    - Append a dated entry to `docs/kiro-journal.md` that records the ownership rule, the inclusive window, and the changed expected outputs for the two fixtures, including the change from "2 seconds" to "0 seconds" for `grimstone-deleted-pod`. Do not include secrets or real cluster data. Do not read `.env` or `.env.*` files.
    - _Requirements: 16.1, 16.2, 16.7, 16.9, 16.10, 16.11, 16.12, 16.13, 18.7_

- [x] 13. Per-rule isolation in classify
  - [x] 13.1 Refactor `classify.ts` for per-rule isolation
    - Define `RuleOutput` (`claim?`, `verdictCandidate?`, `notes?`) and `NamedRule` in `src/rules/types.ts`. Adapt the six Rules to return `RuleOutput`, with the `deleted` Rule returning its Claim and `DELETED` candidate in the same output. Adapt `deriveVerdict` and `buildCannotEstablish` to take candidates, notes and failed-rule entries, and update their existing unit tests for the new shapes.
    - Add the internal `classifyWith(bundle, rules)` in `src/classify.ts`, and make `classify` call `classifyWith(bundle, RULES)`. Do not export `classifyWith` or `NamedRule` from `src/index.ts`.
    - Remove the global `try`/`catch`. Wrap each `rule.run(bundle)` call on its own. When a Rule throws, drop all its output (Claim, Verdict candidate, notes) and add `rule <name> could not be evaluated` to `cannotEstablish`.
    - Keep `Findings.parse` outside any `catch`. Keep the dedupe and sort of `cannotEstablish`. Keep the public API as `classify` and `Findings` only, and keep the Boundary_Test passing.
    - _Requirements: 1.1, 1.3, 1.7, 10.1, 11.4, 13.1, 13.6, 13.7, 13.8, 13.10, 18.3_

  - [x] 13.2 Write unit tests for per-rule isolation
    - In `src/classify.test.ts`, import `classifyWith` from `./classify.js` and inject a Rule whose `run` throws. Use the real Rules for the others on a bundle where several Rules fire (for example `grimstone-payments-worker`).
    - Check that the throwing Rule's Claim is absent, the other Rules' Claims are identical to those of `classify`, `cannotEstablish` contains `rule <name> could not be evaluated`, and the call does not throw.
    - Add a case where the `deleted` Rule throws on a `pod_deleted` bundle: no `deleted` Claim, no `DELETED` Verdict candidate, and the note `rule deleted could not be evaluated`. Add a case where the `rollout` Rule throws and its notes are dropped.
    - Check that `index.ts` exports only `classify` and `Findings`.
    - _Requirements: 13.6, 13.7, 13.8, 13.10, 17.11_

  - [x] 13.3 Strengthen Property 1
    - In `src/classify.property.test.ts`, extend the Property 1 test: for every generated valid bundle, `classify` does not throw and no `cannotEstablish` entry ends with `could not be evaluated`. Keep at least 100 runs and the non-empty `claims` check.
    - **Property 1: Classify never throws and never skips a Rule**
    - **Validates: Requirements 13.1, 13.9, 17.5**

- [x] 14. Final checkpoint - full suite and report fixture outputs
  - Run `pnpm -r build`, `pnpm -r typecheck` and `pnpm -r test --run`. Ensure all tests pass, ask the user if questions arise.
  - Report the actual `classify` output (verdict, claim texts, cited evidence IDs, `cannotEstablish`) for `grimstone-payments-worker` and `grimstone-deleted-pod`, with and without E006 (and E005 for the deleted pod), so it can be compared with Requirement 16.
  - _Requirements: 16.1, 16.2, 16.9, 16.10, 16.11, 16.12_

- [x] 15. Node-memory quote names the condition
  - [x] 15.1 Implement the Condition_Quote in `rules/nodeMemory.ts`
    - Change the cited quote from the bare `"status": "<value>"` text to the substring of the raw `content` that starts at `"type": "MemoryPressure"` and ends at the end of the `"status": "<value>"` text of the same condition object. For E010 this is `"type": "MemoryPressure",\n      "status": "False"`.
    - Keep returning `RuleResult | undefined` with no `category`. Return no Claim when the substring cannot be located in the raw content.
    - _Requirements: 9.1, 9.2, 9.5, 9.6, 9.7, 4.2_

  - [x] 15.2 Update `rules/nodeMemory.test.ts`
    - Update the existing expectations for the new quote.
    - Add a test that the quote contains `MemoryPressure` and its status, is a substring of the raw content, and is not a bare `"status": "False"`.
    - Add a unit or property check, over generated `node_condition` items with several conditions, that the Claim passes `validateCitations` and its quote contains `MemoryPressure`.
    - _Requirements: 9.5, 9.6, 9.7, 17.12_

  - [x] 15.3 Update the fixture tests
    - In `src/fixtures.test.ts`, assert that the `node-memory` Claim for `grimstone-payments-worker` cites E010 with a quote that contains `MemoryPressure` and `"status": "False"`, and that `validateCitations` still returns `{ ok: true }` for every fixture.
    - Check other tests that assert the old node-memory quote (for example `classify.test.ts`) and update them.
    - _Requirements: 16.1, 16.7, 17.12_

- [x] 16. Final checkpoint - run pnpm -r test and report totals
  - Run `pnpm -r test --run`. Ensure all tests pass, ask the user if questions arise.
  - Report the test file and test totals for each package.
  - _Requirements: 9.5, 16.1, 17.12_

## Notes

- Tasks 12 and 13 are change requests on the completed work. Task 13.1 changes the Rule output shape after task 12.2, so the two are not run in parallel.
- All tasks, including every test task, are required. No task is marked optional.
- Property tests in `classify.property.test.ts` and `rollout.property.test.ts` share a file each, so they are scheduled in separate waves.
- Each task references specific requirements for traceability.
- Property tests validate universal correctness properties. Unit and fixture tests validate specific examples.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.2", "4.1"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4.2"] },
    { "id": 4, "tasks": ["4.3", "4.4", "5.1", "5.3", "5.5", "5.7", "5.11", "5.13"] },
    { "id": 5, "tasks": ["5.2", "5.4", "5.6", "5.8", "5.12", "5.14", "6.1", "6.3"] },
    { "id": 6, "tasks": ["5.9", "6.2", "6.4", "7.1"] },
    { "id": 7, "tasks": ["5.10", "7.2", "9.1"] },
    { "id": 8, "tasks": ["8"] },
    { "id": 9, "tasks": ["9.2", "9.7", "9.8"] },
    { "id": 10, "tasks": ["9.3", "10"] },
    { "id": 11, "tasks": ["9.4"] },
    { "id": 12, "tasks": ["9.5"] },
    { "id": 13, "tasks": ["9.6"] },
    { "id": 14, "tasks": ["11"] },
    { "id": 15, "tasks": ["12.1"] },
    { "id": 16, "tasks": ["12.2"] },
    { "id": 17, "tasks": ["12.3"] },
    { "id": 18, "tasks": ["13.1"] },
    { "id": 19, "tasks": ["12.4", "13.2"] },
    { "id": 20, "tasks": ["12.5", "13.3"] },
    { "id": 21, "tasks": ["14"] },
    { "id": 22, "tasks": ["15.1"] },
    { "id": 23, "tasks": ["15.2", "15.3"] },
    { "id": 24, "tasks": ["16"] }
  ]
}
```
