# Requirements Document

## Introduction

The Collector is a one-shot command-line tool in `packages/collector`. It captures an incident bundle for one Kubernetes pod and writes the bundle as a JSON file. It reads from the cluster and never changes cluster state. It redacts secrets before hashing and before writing. It validates the bundle with `parseBundle` and `verifyManifest` from `packages/schema` and refuses to write a bundle that fails either check.

All bundle, evidence, trigger, timing, manifest, missing-evidence and redaction types come from `packages/schema`. The Collector does not redefine them. Output must conform to the schema invariants: unique evidence IDs of the form `E001`, one manifest entry per evidence item, valid JSON content with absolute timestamps for `event` items, and recorded absence for `container_status`, `previous_logs` and `current_logs` when the trigger is `image_pull_failure`.

Out of scope: watch mode, multiple pods per run, and any write operation against the cluster.

## Glossary

- **Collector**: The CLI in `packages/collector` that captures and writes an incident bundle.
- **CLI**: The `spectral collect` command surface of the Collector, parsed with `node:util` `parseArgs`.
- **Kube_Client**: The `@kubernetes/client-node` wrapper the Collector uses for all cluster calls. Tests replace it with a mock.
- **Target_Pod**: The pod named by `--pod` in the namespace named by `--namespace`.
- **Bundle**: An `EvidenceBundle` as defined by `packages/schema`.
- **Evidence_Item**: An `EvidenceItem` as defined by `packages/schema`.
- **Missing_Evidence_Entry**: A `MissingEvidence` record (kind and reason) as defined by `packages/schema`.
- **Unavailable_Log**: A log request that fails with an API error, or a previous-logs request for a container with no previous instance. Its Missing_Evidence_Entry reason carries the Kubernetes API reason.
- **Empty_Log**: A log request that succeeds and returns an empty body, meaning the container produced no output. Its Missing_Evidence_Entry reason states that the container produced no output.
- **Trigger**: One of `container_terminated`, `pod_deleted`, `image_pull_failure`, `pod_failed`, as defined by `packages/schema`.
- **Timing**: One of `before_termination`, `after_termination`, `unknown`, as defined by `packages/schema`.
- **Redactor**: The module `packages/collector/src/redact.ts` that replaces secret patterns in text.
- **Redaction_Placeholder**: The string `[REDACTED:<type>]` that replaces a matched secret, where `<type>` is one of `aws_access_key`, `bearer_token`, `jwt`, `credential_assignment`, `pem_private_key`.
- **Secret_Type**: One of the five pattern classes the Redactor detects: AWS access key, bearer token, JWT, `password=`/`token=`/`secret=`/`api_key=` assignment value, and PEM private key block.
- **Manifest**: The `Manifest` of SHA-256 hashes computed with `hashContent` from `packages/schema`.
- **Validator**: The combination of `parseBundle` and `verifyManifest` from `packages/schema`.
- **RBAC_Manifest**: The file `demo/rbac/collector-readonly.yaml`.
- **E2E_Test**: The integration test that runs against the kind cluster context `kind-spectral-evidence`.

## Requirements

### Requirement 1: Command-line interface

**User Story:** As an SRE, I want a single command that collects evidence for one pod, so that I can capture an incident quickly.

#### Acceptance Criteria

1. THE CLI SHALL accept the invocation `spectral collect --context <ctx> --namespace <ns> --pod <name> [--deployment <name>] [--out <file>] [--log-tail <n>]`.
2. THE CLI SHALL parse arguments with `node:util` `parseArgs` and without a CLI framework.
3. WHEN `--log-tail` is omitted, THE CLI SHALL use a log tail of 200 lines.
4. WHEN `--out` is omitted, THE CLI SHALL write the Bundle to `./bundle-<pod>-<collectedAt>.json` in the current working directory, where `<collectedAt>` is the Bundle `collectedAt` value with `:` replaced by `-`.
5. IF `--context`, `--namespace` or `--pod` is missing, THEN THE CLI SHALL print a message naming the missing option and exit with a non-zero code.
6. IF `--log-tail` is not a positive integer, THEN THE CLI SHALL print a message stating the accepted range and exit with a non-zero code.
7. IF an unknown option or subcommand is supplied, THEN THE CLI SHALL print a usage message and exit with a non-zero code.
8. IF any step of collection, validation or writing fails, THEN THE CLI SHALL print a message that names the failed step and exit with a non-zero code.
9. WHEN collection completes and the Bundle is written, THE CLI SHALL print the output path, the evidence count, the missing-evidence count and the redaction count, and exit with code 0.

### Requirement 2: Read-only cluster access

**User Story:** As a platform engineer, I want the Collector to be unable to change my cluster, so that I can run it during an incident without risk.

#### Acceptance Criteria

1. THE Collector SHALL call the Kubernetes API only with `get` and `list` operations.
2. THE Collector SHALL read cluster data only for pods, pod logs, events, ReplicaSets, Deployments and nodes.
3. THE RBAC_Manifest SHALL define one ClusterRole that grants only the verbs `get` and `list` on the resources `pods`, `pods/log`, `events`, `replicasets`, `deployments` and `nodes`.
4. THE RBAC_Manifest SHALL contain no rule that references Secret resources or any verb other than `get` and `list`.
5. THE Collector SHALL select the cluster with the Kubernetes context given by `--context`.
6. IF the context named by `--context` does not exist in the kubeconfig, THEN THE Collector SHALL exit with a non-zero code and a message naming the context.

### Requirement 3: Evidence identifiers and metadata

**User Story:** As an investigator, I want every evidence item to have a stable ID and absolute timestamps, so that claims can cite it unambiguously.

#### Acceptance Criteria

1. THE Collector SHALL assign Evidence_Item IDs in capture order as `E001`, `E002`, `E003` and so on, with no gaps and no duplicates.
2. THE Collector SHALL set `collectedAt` and every `capturedAt` to an absolute ISO 8601 UTC timestamp.
3. THE Collector SHALL set the `source` of each Evidence_Item to a non-empty string that names the API resource and selector the content came from.
4. WHEN an Evidence_Item is captured after a container termination was observed in the Target_Pod, THE Collector SHALL set its Timing to `after_termination`.
5. WHEN no container termination was observed in the Target_Pod, THE Collector SHALL set the Timing of each Evidence_Item to `unknown`.
6. THE Collector SHALL set Bundle `schemaVersion` to the `SCHEMA_VERSION` constant exported by `packages/schema`.
7. THE Collector SHALL set Bundle `pod` fields `name`, `uid`, `node`, `labels` and `ownerReferences` from the Target_Pod.

### Requirement 4: Container status capture

**User Story:** As an SRE, I want each container's current and last state, so that I can see exit codes and reasons.

#### Acceptance Criteria

1. WHEN the Target_Pod exists, THE Collector SHALL capture one `container_status` Evidence_Item per container for which the Kubernetes API returns a status.
2. THE Collector SHALL include in each `container_status` content the container name, `state`, `lastState` and `restartCount`.
3. WHERE a state or lastState is `terminated`, THE Collector SHALL include its exit code, reason, `startedAt` and `finishedAt` as absolute timestamps.
4. WHERE a state is `waiting`, THE Collector SHALL include its reason and message.
5. IF a container has never started, THEN THE Collector SHALL capture its `container_status` Evidence_Item with the waiting reason and message from the Kubernetes API and with content that states no termination exists for the container.
6. WHEN the Target_Pod has init containers, THE Collector SHALL capture their status in the same manner as the regular containers.
7. IF the Kubernetes API returns no status at all for a container, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `container_status` whose reason contains the container name and states that no status was reported.

### Requirement 5: Log capture

**User Story:** As an SRE, I want previous and current logs per container, so that I can see the output around the failure.

#### Acceptance Criteria

1. WHEN the Target_Pod exists, THE Collector SHALL request the current logs of each container with the tail length given by `--log-tail`.
2. WHEN the Target_Pod exists, THE Collector SHALL request the previous logs of each container with the tail length given by `--log-tail`.
3. WHEN a log request succeeds with a non-empty body, THE Collector SHALL store the returned text as one Evidence_Item of kind `current_logs` or `previous_logs` for that container.
4. IF a log request fails with an API error, or no previous container exists for a previous-logs request, THEN THE Collector SHALL add a Missing_Evidence_Entry of the matching kind whose reason begins with `logs unavailable for container <name>:` followed by the reason reported by the Kubernetes API.
5. IF a log request succeeds with an empty body, THEN THE Collector SHALL add a Missing_Evidence_Entry of the matching kind whose reason is `container <name> produced no output` and SHALL NOT use the logs-unavailable reason text.
6. IF a log request for one container fails, THEN THE Collector SHALL continue collecting logs for the remaining containers.
7. THE Collector SHALL record each Unavailable_Log and each Empty_Log as a Missing_Evidence_Entry and SHALL NOT omit either from the Bundle without a record.

### Requirement 6: Event capture

**User Story:** As an SRE, I want every event about the pod, so that I can reconstruct the timeline before the events expire.

#### Acceptance Criteria

1. THE Collector SHALL list events in the Target_Pod namespace whose `involvedObject` identifies the Target_Pod.
2. WHEN the Target_Pod exists, THE Collector SHALL match events by `involvedObject.uid`.
3. WHEN the Target_Pod no longer exists, THE Collector SHALL match events by `involvedObject.name` and `involvedObject.kind` equal to `Pod`.
4. THE Collector SHALL capture each matching event as one `event` Evidence_Item whose content is JSON that satisfies the `EventContent` schema from `packages/schema`.
5. THE Collector SHALL render `firstTimestamp`, `lastTimestamp` and `eventTime` of each event as absolute ISO 8601 UTC timestamps or `null`.
6. IF an event has all three timestamps null, THEN THE Collector SHALL use the event `metadata.creationTimestamp` as `firstTimestamp`.
7. IF an event cannot be given at least one absolute timestamp, THEN THE Collector SHALL omit that event and add a Missing_Evidence_Entry of kind `event` whose reason states the event name and that no timestamp was available.
8. IF the list of matching events is empty, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `event` that states no events were found.
9. THE Collector SHALL order `event` Evidence_Items by earliest available timestamp, then by event name.

### Requirement 7: Pod spec summary

**User Story:** As an SRE, I want a redacted summary of the pod spec, so that I can see images, resources and probes without exposing secrets.

#### Acceptance Criteria

1. WHEN the Target_Pod exists, THE Collector SHALL capture one `pod_spec` Evidence_Item.
2. THE Collector SHALL include in the `pod_spec` content, per container, the name, image, resource requests and limits, and the liveness, readiness and startup probes.
3. THE Collector SHALL include in the `pod_spec` content `restartPolicy` and `nodeName`.
4. THE Collector SHALL include environment variable names and SHALL NOT include environment variable values or `valueFrom` references.
5. THE Collector SHALL NOT read Secret objects and SHALL NOT include the contents of volumes sourced from Secrets.

### Requirement 8: Rollout capture

**User Story:** As an SRE, I want the rollout history of the owning Deployment, so that I can tell whether a recent change caused the failure.

#### Acceptance Criteria

1. WHEN the Target_Pod has a controller owner reference of kind `ReplicaSet`, THE Collector SHALL read that ReplicaSet and follow its controller owner reference of kind `Deployment`.
2. WHEN the Target_Pod does not exist and `--deployment` is given, THE Collector SHALL read the Deployment named by `--deployment` in the namespace.
3. WHEN a Deployment is resolved, THE Collector SHALL list the ReplicaSets that the Deployment owns and capture one `rollout` Evidence_Item.
4. THE Collector SHALL include in the `rollout` content, for each ReplicaSet, the name, the revision annotation `deployment.kubernetes.io/revision`, the `kubernetes.io/change-cause` annotation and the `creationTimestamp`.
5. THE Collector SHALL order ReplicaSets in the `rollout` content by revision, newest first.
6. IF the ReplicaSet has no `kubernetes.io/change-cause` annotation, THEN THE Collector SHALL record the change cause as `null`.
7. IF the Target_Pod has no controller owner reference and `--deployment` is not given, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `rollout` that states no controller owner exists.
8. IF a read in the owner chain fails, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `rollout` whose reason names the resource and the reason reported by the Kubernetes API.

### Requirement 9: Node condition capture

**User Story:** As an SRE, I want the node's conditions, so that I can rule node pressure in or out.

#### Acceptance Criteria

1. WHEN the Target_Pod is scheduled to a node, THE Collector SHALL read that node and capture one `node_condition` Evidence_Item.
2. THE Collector SHALL include in the `node_condition` content each condition's type, status, reason, message and `lastTransitionTime`.
3. IF the Target_Pod is not scheduled or does not exist, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `node_condition` that states the reason.
4. IF the node read fails, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `node_condition` whose reason contains the reason reported by the Kubernetes API.

### Requirement 10: Neighbor pod capture

**User Story:** As an SRE, I want to see how other pods in the namespace are doing, so that I can tell whether the failure is isolated.

#### Acceptance Criteria

1. THE Collector SHALL list the pods in the Target_Pod namespace other than the Target_Pod.
2. THE Collector SHALL capture one `neighbor_pod` Evidence_Item per neighbor pod.
3. THE Collector SHALL include in each `neighbor_pod` content the pod name, phase, per-container ready flag, restart count, and current waiting or terminated reason.
4. IF the namespace has no other pods, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `neighbor_pod` that states no neighbor pods exist.
5. IF the pod list fails, THEN THE Collector SHALL add a Missing_Evidence_Entry of kind `neighbor_pod` whose reason contains the reason reported by the Kubernetes API.

### Requirement 11: Trigger selection

**User Story:** As an investigator, I want the Bundle to state why it was collected, so that the classifier can interpret the evidence.

#### Acceptance Criteria

1. IF the Target_Pod does not exist, THEN THE Collector SHALL set the Trigger to `pod_deleted`.
2. WHEN the Target_Pod exists and a container is waiting with reason `ErrImagePull` or `ImagePullBackOff`, THE Collector SHALL set the Trigger to `image_pull_failure`.
3. WHEN the Target_Pod exists, no container is waiting with an image pull reason, and any container has a `lastState.terminated`, THE Collector SHALL set the Trigger to `container_terminated`.
4. WHEN the Target_Pod exists, no earlier Trigger rule applies, and the pod phase is `Failed`, THE Collector SHALL set the Trigger to `pod_failed`.
5. WHEN more than one Trigger rule applies, THE Collector SHALL select the first applicable rule in the order `pod_deleted`, `image_pull_failure`, `container_terminated`, `pod_failed`.
6. IF the Target_Pod exists and no Trigger rule applies, THEN THE Collector SHALL exit with a non-zero code and a message stating that the pod shows no failure condition and that no Bundle was written.
7. WHEN the Trigger is `image_pull_failure`, THE Collector SHALL ensure that each of `container_status`, `previous_logs` and `current_logs` is either captured as an Evidence_Item or recorded as a Missing_Evidence_Entry, and SHALL add no Missing_Evidence_Entry for a kind that was captured.

### Requirement 12: Deleted pod collection

**User Story:** As an SRE, I want evidence even after the pod is gone, so that deleted pods still leave a record.

#### Acceptance Criteria

1. IF the Kubernetes API reports that the Target_Pod does not exist, THEN THE Collector SHALL continue collection in deleted-pod mode instead of failing.
2. WHILE in deleted-pod mode, THE Collector SHALL capture events by `involvedObject.name`.
3. WHILE in deleted-pod mode and `--deployment` is given, THE Collector SHALL capture the rollout of that Deployment.
4. WHILE in deleted-pod mode, THE Collector SHALL add Missing_Evidence_Entries of kinds `container_status`, `previous_logs`, `current_logs`, `pod_spec` and `node_condition`, each stating that the pod no longer exists.
5. WHILE in deleted-pod mode and `--deployment` is not given, THE Collector SHALL add a Missing_Evidence_Entry of kind `rollout` that states no Deployment was specified and the pod no longer exists.
6. WHILE in deleted-pod mode, THE Collector SHALL set Bundle `pod.uid` to the `involvedObject.uid` found in the earliest matching event, or to the string `unknown` when no event is found.
7. WHILE in deleted-pod mode, THE Collector SHALL set Bundle `pod.node` to `null`, `pod.labels` to an empty object and `pod.ownerReferences` to an empty array.
8. IF the Kubernetes API returns an error other than not-found when reading the Target_Pod, THEN THE Collector SHALL exit with a non-zero code and a message that includes the reported reason.

### Requirement 13: Secret redaction

**User Story:** As a security-conscious engineer, I want secrets removed before anything is hashed or written, so that bundles are safe to share.

#### Acceptance Criteria

1. THE Redactor SHALL detect AWS access key IDs, bearer tokens, JSON Web Tokens, values assigned by `password=`, `token=`, `secret=` and `api_key=`, and PEM private key blocks.
2. WHEN the Redactor detects a Secret_Type match, THE Redactor SHALL replace the matched secret value with the Redaction_Placeholder for that Secret_Type.
3. WHEN the Redactor replaces a match, THE Redactor SHALL add one to the redaction count.
4. THE Collector SHALL apply the Redactor to all captured text, including log text, event messages, container status messages, pod spec content, rollout annotations, node condition messages, neighbor pod content and Missing_Evidence_Entry reasons.
5. THE Collector SHALL apply the Redactor to Evidence_Item content before computing hashes and before writing the Bundle.
6. THE Collector SHALL set `redaction.redactedCount` to the total number of replacements made across the Bundle and `redaction.rulesVersion` to a non-empty version string of the redaction rules.
7. THE Redactor SHALL produce output that, when applied again, yields the same text and adds zero to the redaction count (idempotence).
8. WHEN the Redactor runs on the text of an `event` Evidence_Item, THE Collector SHALL produce content that is still valid JSON satisfying `EventContent`.
9. THE Collector SHALL NOT capture environment variable values.
10. THE Collector SHALL NOT read Secret objects from the cluster.
11. THE Collector SHALL NOT write raw environment values or Secret data to logs, standard output or standard error.

### Requirement 14: Bundle assembly, validation and writing

**User Story:** As an investigator, I want the Collector to refuse to write a bad bundle, so that every file on disk is trustworthy.

#### Acceptance Criteria

1. THE Collector SHALL compute each Manifest entry with `hashContent` from `packages/schema` on the redacted Evidence_Item content.
2. THE Collector SHALL set `manifest.algorithm` to `sha256` and include exactly one entry per Evidence_Item.
3. THE Collector SHALL run `parseBundle` on the assembled Bundle and `verifyManifest` on the parsed result before writing any file.
4. IF `parseBundle` or `verifyManifest` reports a failure, THEN THE Collector SHALL write no file, print each reported issue, and exit with a non-zero code.
5. WHEN validation succeeds, THE Collector SHALL write the Bundle as JSON to the output path.
6. IF the output file cannot be written, THEN THE Collector SHALL exit with a non-zero code and a message that includes the path and the reason.
7. FOR ALL Bundles written by the Collector, reading the file and running `parseBundle` and `verifyManifest` SHALL succeed (round-trip property).
8. THE Collector SHALL import every schema type and validation function from `packages/schema` through its public `src/index.ts` export.

### Requirement 15: Partial failure handling

**User Story:** As an SRE, I want a failed read of one evidence kind to not abort the whole collection, so that I still get everything else.

#### Acceptance Criteria

1. IF a read for one evidence kind fails with an API error, THEN THE Collector SHALL record a Missing_Evidence_Entry for that kind and continue collecting the remaining kinds.
2. IF the Kubernetes API is unreachable or rejects authentication, THEN THE Collector SHALL exit with a non-zero code and a message stating the cause, and write no file.
3. THE Collector SHALL include the Kubernetes API reason text in each Missing_Evidence_Entry produced by a failed read, after redaction.

### Requirement 16: Tests

**User Story:** As a maintainer, I want automated tests on the Collector, so that redaction and bundle validity are proven rather than assumed.

#### Acceptance Criteria

1. THE Collector test suite SHALL include unit tests that run against a mocked Kube_Client with responses shaped like the bundles in `fixtures/`.
2. THE Collector test suite SHALL include unit tests for trigger selection covering each of the four Triggers and the no-failure error case.
3. THE Collector test suite SHALL include a unit test for the deleted-pod case that checks events by name, the optional rollout, and Missing_Evidence_Entries for container status and logs.
4. THE Collector test suite SHALL include unit tests showing that an Unavailable_Log and an Empty_Log produce distinct Missing_Evidence_Entry reasons, and that the Unavailable_Log reason contains the mocked Kubernetes API reason.
5. THE Collector test suite SHALL include a unit test in which a container waiting with reason `ImagePullBackOff` yields a captured `container_status` Evidence_Item with the waiting reason and message and no `container_status` Missing_Evidence_Entry, and a unit test in which a container with no reported status yields a `container_status` Missing_Evidence_Entry.
6. THE Collector test suite SHALL include a property-based test with fast-check in which, FOR ALL random text with a seeded secret of each Secret_Type embedded at any position, the redacted output contains no seeded secret value.
7. THE Collector test suite SHALL include a property-based test in which, FOR ALL random text, redacting the redacted output yields the same output.
8. THE Collector test suite SHALL include a property-based test in which, FOR ALL random mocked Kubernetes responses, the Bundle built by the Collector passes `parseBundle` and `verifyManifest`.
9. THE Collector test suite SHALL include a property-based test in which, FOR ALL random mocked responses, `redaction.redactedCount` equals the number of replacements in the Bundle.
10. WHERE the environment variable `SPECTRAL_E2E` equals `1`, THE E2E_Test SHALL run the Collector against the kind cluster context `kind-spectral-evidence` and validate the written Bundle with `parseBundle` and `verifyManifest`.
11. WHILE `SPECTRAL_E2E` is not equal to `1`, THE E2E_Test SHALL be skipped.
12. THE Collector test suite SHALL use only synthetic data and SHALL NOT use real cluster data.
13. THE Collector test suite SHALL keep each test file next to the source file it covers.

### Requirement 17: Package structure and tooling

**User Story:** As a maintainer, I want the package to follow the repository conventions, so that it fits the monorepo.

#### Acceptance Criteria

1. THE Collector SHALL be written in TypeScript in strict mode inside the pnpm workspace package `packages/collector`.
2. THE Collector SHALL export its public API from `packages/collector/src/index.ts`.
3. THE Collector SHALL use `@kubernetes/client-node` for all cluster access.
4. THE Collector SHALL declare a dependency on the `packages/schema` workspace package and SHALL NOT redefine schema types.
5. THE Collector SHALL use Vitest and fast-check for tests.
6. THE Collector SHALL not require any paid service or network access beyond the target cluster API.
