# Implementation Plan: Collector

## Overview

The Collector (`@spectral/collector`, `packages/collector`) is built bottom-up in TypeScript (strict mode), using pnpm only. Pure modules come first (redactor, trigger), then the `KubeClient` boundary and its mocks, the capturers, `assemble.ts`, `collect.ts`, `write.ts`, `cli.ts`, the RBAC manifest, cross-module property tests and the gated e2e test.

Every task ends with the package tests passing:

`pnpm --filter @spectral/collector test --run`

Each task must leave that command green and `pnpm --filter @spectral/collector typecheck` clean before it is considered done. Run tests with `--run` so Vitest does not start watch mode.

`@spectral/schema` resolves through its built `dist/`. If `dist/` is stale or missing, run `pnpm --filter @spectral/schema build` first.

All schema types and functions (`EvidenceBundle`, `EvidenceItem`, `MissingEvidence`, `hashContent`, `parseBundle`, `verifyManifest`, `SCHEMA_VERSION`, and so on) are imported from `@spectral/schema`. They are never redefined (Requirements 14.8, 17.4). All test data is synthetic (Requirement 16.12). Each test file sits next to the source file it covers (Requirement 16.13).

## Tasks

- [x] 1. Scaffold the `packages/collector` package
  - Create `packages/collector/package.json` named `@spectral/collector` with `"type": "module"`, scripts `build`, `typecheck` and `test` (`vitest`), a `bin` entry `spectral` pointing at the built CLI, and dependencies `@spectral/schema` (`workspace:*`) and `@kubernetes/client-node`
  - Add devDependencies `vitest`, `fast-check`, `typescript`, `@types/node` and `yaml`, using the same version ranges as `packages/schema/package.json`
  - Create `tsconfig.json` (strict) and `tsconfig.build.json` mirroring `packages/schema`
  - Create `vitest.config.ts`
  - Create `src/index.ts` as an empty public API barrel
  - Add a smoke test `src/index.test.ts` that imports `SCHEMA_VERSION` from `@spectral/schema` and the barrel
  - Run `pnpm install` so `pnpm-lock.yaml` updates. Confirm `pnpm-workspace.yaml` covers `packages/*`
  - Package tests must pass: `pnpm --filter @spectral/collector test --run`
  - _Requirements: 14.8, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6_

- [x] 2. Implement the redactor
  - [x] 2.1 Implement `src/redact.ts`
    - Export `REDACTION_RULES_VERSION` (non-empty string), `RedactResult` and `redact(text)`
    - Implement five ordered rules: AWS access key ID, bearer token, JWT, `password=`/`token=`/`secret=`/`api_key=` assignment value, PEM private key block
    - Each match becomes `[REDACTED:<type>]` and adds one to `count`
    - Later rules must not re-match earlier placeholders (idempotence)
    - Add `src/redact.test.ts` with one example per Secret_Type, a no-match example and a count example
    - Export from `src/index.ts`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 13.1, 13.2, 13.3, 13.6_

  - [x] 2.2 Implement `redactJsonStrings` in `src/redact.ts`
    - Walk parsed JSON, redact string values only (never object keys), recurse into arrays and objects, and sum counts
    - Extend `src/redact.test.ts` with these cases:
      - a PEM block with newlines inside a string value
      - a secret adjacent to a closing quote or backslash
      - a secret-looking object key that stays unchanged
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 13.2, 13.3, 13.8_

  - [x] 2.3 Write property test for redaction leaving no seeded secret
    - Create `src/redact.property.test.ts` with an arbitrary per Secret_Type that embeds a known secret at a random offset in random text
    - **Property 1: Redaction leaves no seeded secret in the output**
    - **Validates: Requirements 13.1, 13.2, 16.6**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 2.4 Write property test for redaction idempotence
    - In `src/redact.property.test.ts`, check that `redact(redact(t).text)` equals `redact(t).text` with count 0, over random text, including text with seeded secrets
    - **Property 2: Redaction is idempotent**
    - **Validates: Requirements 13.7, 16.7**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

- [x] 3. Define the `KubeClient` boundary and test mocks
  - [x] 3.1 Implement `src/kubeClient.ts`
    - Define the `KubeClient` interface and `PodNotFound` from the design
    - Add type-only re-exports of `V1Pod`, `CoreV1Event`, `V1ReplicaSet`, `V1Deployment` and `V1Node`
    - Implement `createKubeClient(context)` using `@kubernetes/client-node`. It must use only `get`, `read` and `list` calls, and read only pods, pod logs, events, ReplicaSets, Deployments and nodes
    - Throw `ContextNotFoundError` naming the context when it is absent from the kubeconfig
    - Map API errors to objects carrying a `reason` string. Map a 404 on pod read to `PodNotFound`
    - Distinguish an unreachable or auth-rejected API from ordinary API errors with a typed `ClusterUnreachableError`
    - Never read Secret objects
    - Add `src/kubeClient.test.ts`. It loads an in-memory kubeconfig with `KubeConfig.loadFromString`, makes no network calls, and reads no files from the home directory. It covers context-not-found
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 2.1, 2.2, 2.5, 2.6, 5.4, 12.1, 12.8, 13.10, 15.2, 17.3_

  - [x] 3.2 Add mock client and arbitraries in `src/test-helpers.ts` and `src/arbitraries.ts`
    - `test-helpers.ts`: `mockKubeClient(overrides)` returns a `KubeClient`, plus synthetic builders for pods, events, ReplicaSets, Deployments and nodes shaped like `fixtures/image-ghost.json`, `fixtures/oom-ghost.json` and `fixtures/probe-ghost.json`
    - `arbitraries.ts`: fast-check arbitraries for container statuses, log outcomes (non-empty, empty, API error), event records, ReplicaSet annotations, and secret-seeded text. Reuse patterns from `packages/schema/src/arbitraries.ts`
    - Add `src/test-helpers.test.ts` with a short sanity test of the builders
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 16.1, 16.12, 16.13_

  - [x] 3.3 Write `src/boundary.test.ts`
    - Read every `.ts` file under `packages/collector/src` and assert that `@kubernetes/client-node` is imported (including `import type`) only in `kubeClient.ts`
    - Assert that other modules import Kubernetes types from `./kubeClient`
    - Assert that no source file calls `create`, `patch`, `replace`, `delete` or `connect` Kubernetes API methods
    - Exclude `*.test.ts` files from the scan, except for this file's own rules
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 2.1, 2.2, 17.3_

- [x] 4. Implement trigger selection and timing
  - [x] 4.1 Implement `src/trigger.ts`
    - Export `TriggerInput`, `selectTrigger(input): Trigger | null` with precedence `pod_deleted`, `image_pull_failure`, `container_terminated`, `pod_failed`, then `null`
    - Export `timingFor(terminationObserved: boolean): Timing`, which returns `after_termination` or `unknown`
    - Add `src/trigger.test.ts` with one example per Trigger and the no-failure case
    - Export from `src/index.ts`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 3.4, 3.5, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 16.2_

  - [x] 4.2 Write property test for trigger precedence
    - Create `src/trigger.property.test.ts` and enumerate or generate all combinations of the four flags
    - **Property 9: Trigger precedence is total and deterministic**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.6**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 4.3 Write property test for timing
    - In `src/trigger.property.test.ts`, check that every item's Timing is `after_termination` when a termination was observed and `unknown` otherwise
    - **Property 5: Timing reflects whether a termination was observed**
    - **Validates: Requirements 3.4, 3.5**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

- [x] 5. Implement the capturers
  - [x] 5.1 Implement `src/capture/containerStatus.ts`
    - `CaptureResult` type shared in `src/capture/types.ts`
    - One `container_status` item per container and init container, with name, `state`, `lastState` and `restartCount`
    - Include exit code, reason, `startedAt` and `finishedAt` for terminated states, and reason and message for waiting states
    - Never-started containers state that no termination exists
    - Containers with no reported status yield a `container_status` `MissingEvidence` whose reason contains the container name
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 3.3_

  - [x] 5.2 Write unit tests for container status
    - Create `src/capture/containerStatus.test.ts`
    - Cover an `ImagePullBackOff` container: captured item with waiting reason and message, no `container_status` missing entry
    - Cover a container with no reported status: a `container_status` missing entry
    - Cover init containers and terminated states
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 4.3, 4.4, 4.5, 4.6, 4.7, 16.5_

  - [x] 5.3 Implement `src/capture/logs.ts`
    - `captureLogs(client, namespace, pod, tailLines)` requests current and previous logs per container
    - A non-empty body becomes a `current_logs` or `previous_logs` item
    - An API error or no previous container becomes `MissingEvidence` with reason `logs unavailable for container <name>: <api reason>`
    - An empty body becomes `MissingEvidence` with reason `container <name> produced no output`
    - A failure on one container does not stop the others
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

  - [x] 5.4 Write unit tests for logs
    - Create `src/capture/logs.test.ts` with a mocked API reason string
    - Show that Unavailable_Log and Empty_Log reasons differ and that the unavailable reason contains the mocked reason
    - Show that one failing container does not stop the others
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 5.4, 5.5, 5.6, 16.4_

  - [x] 5.5 Write property test for log outcome mapping
    - Create `src/capture/logs.property.test.ts`
    - **Property 6: Log outcomes map to distinct, correctly-shaped records**
    - **Validates: Requirements 5.3, 5.4, 5.5, 16.4**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 5.6 Implement `src/capture/events.ts`
    - Match by `involvedObject.uid` when the pod exists, and by `involvedObject.name` plus `kind` equal to `Pod` when it does not
    - Shape content to `EventContent` with absolute ISO 8601 UTC `firstTimestamp`, `lastTimestamp` and `eventTime`, or `null`
    - Fall back to `metadata.creationTimestamp` as `firstTimestamp` when all three are null
    - Omit events with no usable timestamp and record a `MissingEvidence` naming the event
    - Record `MissingEvidence` when no events match
    - Sort by earliest available timestamp, then event name
    - Validate content against `EventContent` from `@spectral/schema`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9_

  - [x] 5.7 Write property test for event ordering and timestamp fallback
    - Create `src/capture/events.property.test.ts`
    - **Property 7: Event ordering and timestamp fallback**
    - **Validates: Requirements 6.5, 6.6, 6.7, 6.9**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 5.8 Implement `src/capture/podSpec.ts`
    - One `pod_spec` item with per-container name, image, resource requests and limits, and liveness, readiness and startup probes, plus `restartPolicy` and `nodeName`
    - Include env var names only, never values or `valueFrom`
    - Never include the contents of Secret-sourced volumes
    - Add `src/capture/podSpec.test.ts` asserting that env values, `valueFrom` and Secret volume data are absent
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 13.9, 13.10_

  - [x] 5.9 Implement `src/capture/rollout.ts`
    - Follow the Pod, ReplicaSet and Deployment owner chain, or read the `--deployment` Deployment when the pod is gone
    - List owned ReplicaSets and emit one `rollout` item with name, revision annotation `deployment.kubernetes.io/revision`, `kubernetes.io/change-cause` (`null` when absent) and `creationTimestamp`, ordered newest revision first
    - Record `MissingEvidence` for no controller owner, or for a failed read, naming the resource and API reason
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 12.3, 12.5_

  - [x] 5.10 Write property test for rollout ordering
    - Create `src/capture/rollout.property.test.ts`
    - **Property 8: Rollout ordering and change-cause default**
    - **Validates: Requirements 8.5, 8.6**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 5.11 Implement `src/capture/nodeCondition.ts` and `src/capture/neighborPods.ts`
    - `nodeCondition`: one `node_condition` item with each condition's type, status, reason, message and `lastTransitionTime`. Record `MissingEvidence` when the pod is unscheduled or gone, or when the node read fails
    - `neighborPods`: one `neighbor_pod` item per other pod with name, phase, per-container ready flag, restart count and current waiting or terminated reason. Record `MissingEvidence` when there are no neighbors or the list fails
    - Add `src/capture/nodeCondition.test.ts` and `src/capture/neighborPods.test.ts` covering success, absence and API-error cases
    - Export all capturers from `src/index.ts`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 10.1, 10.2, 10.3, 10.4, 10.5_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass (`pnpm --filter @spectral/collector test --run`), ask the user if questions arise.

- [x] 7. Implement bundle assembly
  - [x] 7.1 Implement `src/assemble.ts`
    - `buildBundle(input): { bundle, redactedCount }`
    - Redact every evidence `content` and every `missingEvidence[].reason`
    - For `event` items, do `JSON.parse`, then `redactJsonStrings`, then `JSON.stringify`. Throw typed `EventContentError` when the content does not parse
    - Assign IDs `E001`, `E002`, … in capture order
    - Compute manifest entries with `hashContent` over the redacted content, with algorithm `sha256` and one entry per item
    - Set `schemaVersion` to `SCHEMA_VERSION`, `redaction.redactedCount` to the total, and `redaction.rulesVersion` to `REDACTION_RULES_VERSION`
    - Set the `source` of each item to a non-empty string naming the API resource and selector
    - Add `src/assemble.test.ts` with these cases:
      - IDs are sequential
      - Manifest hashes match the redacted content
      - Secrets in logs and in missing reasons are redacted
      - An invalid event JSON throws `EventContentError`
      - The output passes `parseBundle` and `verifyManifest`
    - Export from `src/index.ts`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 3.1, 3.2, 3.3, 3.6, 13.4, 13.5, 13.6, 13.8, 13.11, 14.1, 14.2_

  - [x] 7.2 Write property test for redaction count accounting
    - Create `src/assemble.property.test.ts`
    - **Property 3: Total redaction count equals total replacements**
    - **Validates: Requirements 13.3, 13.6, 16.9**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 7.3 Write property test for event redaction preserving valid JSON
    - In `src/redact.property.test.ts`, generate random `EventContent` objects with seeded secrets (including PEM blocks with newlines and secrets adjacent to quotes or backslashes) in any string field
    - Run each through `buildBundle`. Assert the content parses, satisfies `EventContent`, contains no seed, keeps the same keys, and adds exactly the expected count
    - **Property 11: Event redaction preserves valid JSON and removes seeded secrets**
    - **Validates: Requirements 13.2, 13.4, 13.5, 13.6, 13.8, 6.4**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

- [x] 8. Implement the collection orchestrator
  - [x] 8.1 Implement `src/collect.ts`
    - `runCollection(opts, client): Promise<CollectionResult>` returns a discriminated result and never calls `process.exit`
    - Resolve the pod. On `PodNotFound`, enter deleted-pod mode:
      - capture events by name
      - capture the rollout when `--deployment` is given, otherwise record the "no Deployment specified and pod no longer exists" `MissingEvidence`
      - add "pod no longer exists" `MissingEvidence` for `container_status`, `previous_logs`, `current_logs`, `pod_spec` and `node_condition`
      - set `pod.uid` from the earliest matching event or `unknown`, `pod.node` to `null`, `labels` to `{}` and `ownerReferences` to `[]`
    - For a pod that exists, populate `pod` fields `name`, `uid`, `node`, `labels` and `ownerReferences`
    - Fail with a message that includes the reason when reading the pod returns a non-not-found error
    - Select the Trigger. Return a failure result stating the pod shows no failure condition and no Bundle was written when none applies
    - Apply `timingFor` to every captured item
    - Guarantee that for `image_pull_failure`, each of `container_status`, `previous_logs` and `current_logs` is captured or recorded as missing, and never both
    - Wrap each capturer so a failure records a `MissingEvidence` with the redacted API reason and collection continues
    - Return a failure result on an unreachable or auth-rejected API
    - Call `buildBundle`, then `parseBundle` and `verifyManifest`. Return each issue on failure and write nothing
    - Export from `src/index.ts`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 3.2, 3.4, 3.5, 3.7, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 14.3, 14.4, 15.1, 15.2, 15.3_

  - [x] 8.2 Write unit tests for `runCollection`
    - Create `src/collect.test.ts` with a mocked `KubeClient` and responses shaped like `fixtures/image-ghost.json`, `fixtures/oom-ghost.json` and `fixtures/probe-ghost.json`
    - Cover the deleted-pod case: events by name, optional rollout, and `MissingEvidence` for container status and logs
    - Cover each of the four Triggers end to end and the no-failure error case
    - Cover the `image_pull_failure` completeness rule
    - Cover a non-not-found pod read error and an unreachable API
    - Cover a failing capturer being recorded while the others continue
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 11.6, 11.7, 12.1, 12.2, 12.3, 12.4, 12.8, 15.1, 15.2, 16.1, 16.2, 16.3_

- [x] 9. Implement bundle writing
  - [x] 9.1 Implement `src/write.ts`
    - `writeBundleFile(path, bundle)` writes JSON as UTF-8 and is the only output module that touches the filesystem
    - Errors carry the path and the OS reason
    - Add `src/write.test.ts` using a temp directory. It covers a successful write and re-read, plus an unwritable path that reports the path and reason
    - Export from `src/index.ts`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 14.5, 14.6_

- [x] 10. Implement the CLI
  - [x] 10.1 Implement `src/cli.ts` and the executable entry point
    - `parseCliArgs(argv)` uses `node:util` `parseArgs` and supports `collect --context --namespace --pod [--deployment] [--out] [--log-tail]`, with `logTail` defaulting to 200
    - It throws `CliUsageError` for a missing required option (naming it), a non-positive-integer `--log-tail` (stating the accepted range), or an unknown option or subcommand (printing usage)
    - `defaultOutputPath(pod, collectedAt)` returns `./bundle-<pod>-<collectedAt with : replaced by ->.json`
    - `main(argv)` composes `parseCliArgs`, `createKubeClient`, `runCollection` and `writeBundleFile`. It prints the failed step on failure, prints output path, evidence count, missing-evidence count and redaction count on success, returns the exit code, and never prints raw env values or Secret data
    - Create `src/bin.ts` that calls `main` and sets `process.exitCode`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.6, 13.11_

  - [x] 10.2 Write unit tests for the CLI
    - Create `src/cli.test.ts` covering missing options, bad `--log-tail`, unknown option or subcommand, the default log tail, the default output path, and `main` with a mocked client and a temp output directory
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9_

  - [x] 10.3 Finalize the public API in `src/index.ts`
    - Export `redact`, `redactJsonStrings`, `REDACTION_RULES_VERSION`, `selectTrigger`, `buildBundle`, `runCollection`, `writeBundleFile`, `parseCliArgs`, `main`, the `KubeClient` types and the capturers
    - Confirm the build with `pnpm --filter @spectral/collector build`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 17.2_

- [x] 11. Add the read-only RBAC manifest
  - [x] 11.1 Create `demo/rbac/collector-readonly.yaml`
    - Define one ClusterRole granting only `get` and `list` on `pods`, `pods/log`, `events`, `replicasets`, `deployments` and `nodes`, with the correct API groups
    - Add a ServiceAccount and ClusterRoleBinding for the demo. Include no Secrets rule and no other verbs
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 2.3, 2.4_

  - [x] 11.2 Write `src/rbac.test.ts`
    - Parse the YAML with the `yaml` devDependency and assert that the rules grant only `get` and `list` on the six named resources and never reference `secrets`
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 2.3, 2.4_

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass (`pnpm --filter @spectral/collector test --run`), ask the user if questions arise.

- [x] 13. Add end-to-end property tests over mocked clusters
  - [x] 13.1 Write property test for bundle validity and disk round-trip
    - Create `src/collect.property.test.ts` generating random mocked Kubernetes responses (any mix of present or absent containers, logs, events, rollout, node and neighbors, and any Trigger)
    - Assert that the Bundle from `runCollection` passes `parseBundle` and then `verifyManifest`, and that writing it with `writeBundleFile` to a temp file and reading it back also passes
    - **Property 4: Assembled bundles always pass validation and round-trip through disk**
    - **Validates: Requirements 3.1, 11.7, 14.1, 14.2, 14.3, 14.7, 16.8**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

  - [x] 13.2 Write property test for partial-failure isolation
    - In `src/collect.property.test.ts`, make a random non-empty subset of evidence kinds fail with a simulated API reason
    - Assert that a Bundle is still produced, each failing kind has a `MissingEvidence` containing the redacted reason, and every other kind is still captured
    - **Property 10: Partial capture failures are isolated and recorded**
    - **Validates: Requirements 15.1, 15.3**
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`

- [x] 14. Add the gated end-to-end test
  - [x] 14.1 Write `src/e2e.test.ts`
    - Use `describe.skipIf(process.env.SPECTRAL_E2E !== "1")`
    - When enabled, run `main` against context `kind-spectral-evidence` using the `demo/grimstone` incident, write to a temp directory, and validate the file with `parseBundle` and `verifyManifest`
    - Without `SPECTRAL_E2E=1` the test is skipped, so the default package run stays green and offline
    - Package tests must pass: `pnpm --filter @spectral/collector test --run`
    - _Requirements: 16.10, 16.11, 16.12_

- [x] 15. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass (`pnpm --filter @spectral/collector test --run`), run `pnpm --filter @spectral/collector typecheck` and `pnpm --filter @spectral/collector build`, and ask the user if questions arise.

## Notes

- All tasks, including the test tasks, are required. No task is optional.
- Every task must leave `pnpm --filter @spectral/collector test --run` green. Use pnpm only, never npm.
- Property tests are tagged with `// Feature: collector, Property N: <text>` and run at least 100 iterations.
- The design table lists Property 4 under `assemble.property.test.ts`. This plan places Property 4 in `collect.property.test.ts` because it needs `runCollection` and `writeBundleFile`, which come after `assemble.ts`.
- Property 5 lives in `trigger.property.test.ts` as in the design. This plan adds `timingFor` to `trigger.ts` so it can be tested in isolation.
- Property 11 is written in `redact.property.test.ts` after `buildBundle` exists (task 7.3).
- `boundary.test.ts` (task 3.3) is added before the capturers so every later module is checked against the `KubeClient` boundary as it is written.
- The e2e test never runs by default and needs a `kind-spectral-evidence` cluster from `demo/grimstone`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["2.3", "3.1"] },
    { "id": 4, "tasks": ["2.4", "3.2"] },
    { "id": 5, "tasks": ["3.3", "4.1"] },
    { "id": 6, "tasks": ["4.2", "5.1"] },
    { "id": 7, "tasks": ["4.3", "5.2", "5.3"] },
    { "id": 8, "tasks": ["5.4", "5.6"] },
    { "id": 9, "tasks": ["5.5", "5.7", "5.8"] },
    { "id": 10, "tasks": ["5.9"] },
    { "id": 11, "tasks": ["5.10", "5.11"] },
    { "id": 12, "tasks": ["6"] },
    { "id": 13, "tasks": ["7.1"] },
    { "id": 14, "tasks": ["7.2", "7.3", "8.1"] },
    { "id": 15, "tasks": ["8.2", "9.1"] },
    { "id": 16, "tasks": ["10.1"] },
    { "id": 17, "tasks": ["10.2", "10.3", "11.1"] },
    { "id": 18, "tasks": ["11.2"] },
    { "id": 19, "tasks": ["12"] },
    { "id": 20, "tasks": ["13.1"] },
    { "id": 21, "tasks": ["13.2"] },
    { "id": 22, "tasks": ["14.1"] },
    { "id": 23, "tasks": ["15"] }
  ]
}
```
