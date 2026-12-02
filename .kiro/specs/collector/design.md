# Design Document

## Overview

The Collector is a one-shot CLI, `spectral collect`, that captures an incident bundle for a single Kubernetes pod and writes it as a JSON file conforming to `EvidenceBundle` from `packages/schema`. It reads the cluster through `@kubernetes/client-node` with `get`/`list` calls only, redacts secrets from every piece of captured text, assembles a bundle, validates it with `parseBundle` and `verifyManifest`, and writes it only if both checks pass. If the target pod no longer exists, it switches to deleted-pod mode and still produces a bundle from events, rollout history and recorded absences.

The CLI is a thin wrapper. All real logic — trigger selection, evidence capture, redaction, bundle assembly — lives in pure or cluster-call-isolated functions so that it can be unit- and property-tested against mocked Kubernetes responses, matching the shapes already codified in `fixtures/*.json`.

## Architecture

```mermaid
flowchart TD
    CLI["cli.ts\nparseArgs → options"] --> Orchestrator["collect.ts\nrunCollection(options, kubeClient)"]
    Orchestrator --> KubeClient["kubeClient.ts\nthin @kubernetes/client-node wrapper"]
    Orchestrator --> Trigger["trigger.ts\nselectTrigger(podState)"]
    Orchestrator --> Capturers["capture/*.ts\none module per evidence kind"]
    Capturers --> Redactor["redact.ts\nredact(text) → {text, count}"]
    Orchestrator --> Assembler["assemble.ts\nbuildBundle(evidence, missing, ...)"]
    Assembler --> Schema["@spectral/schema\nhashContent, parseBundle, verifyManifest"]
    Assembler --> Writer["write.ts\nwriteBundleFile(path, bundle)"]
    CLI --> Writer
    KubeClient -. mocked in tests .-> Capturers
```

### Guarantee: all cluster access goes through `KubeClient`

`kubeClient.ts` (`createKubeClient`) is the only module in `packages/collector/src` that imports `@kubernetes/client-node`. `collect.ts`, every `capture/*.ts` module, `assemble.ts` and `cli.ts` receive a `KubeClient` (or already-fetched plain data) and never import the library. Types such as `V1Pod` are re-exported from `kubeClient.ts` as type-only exports, so other modules depend on the interface and not on the library. This keeps the read-only surface (Requirement 2.1, 2.2) in one auditable file and lets every test substitute a mock (Requirement 16.1). No test touches a real cluster unless `SPECTRAL_E2E=1` (Requirement 16.10, 16.11). The boundary is enforced by a test (see Testing Strategy).

### Guarantee: event redaction operates on parsed JSON

For `event` evidence, redaction never runs over serialized JSON text. `assemble.ts` parses the content, walks the parsed object, redacts every string value (not keys), and re-serializes with `JSON.stringify`. The result is always valid JSON that satisfies `EventContent` (Requirement 13.8, 6.4). Running regexes over the serialized text could corrupt it, for example a PEM block whose newlines are escaped as `\n`, or a match adjacent to a closing quote.

- **cli.ts**: parses `process.argv` with `node:util` `parseArgs`, validates option shape (Requirement 1), builds the default output path, calls `runCollection`, prints the final summary or error, and sets `process.exitCode`.
- **collect.ts**: the orchestrator. Resolves the target pod, decides deleted-pod vs normal mode, calls each capturer, selects the Trigger, assembles and validates the Bundle, and returns a result object — it never calls `process.exit` itself, which keeps it unit-testable.
- **kubeClient.ts**: a narrow interface (`KubeClient`) wrapping the handful of `@kubernetes/client-node` calls the Collector needs. Tests supply a mock implementation; the fixture shapes in `fixtures/*.json` describe the data these calls must be able to produce.
- **capture/*.ts**: one pure-ish module per evidence kind (`containerStatus.ts`, `logs.ts`, `events.ts`, `podSpec.ts`, `rollout.ts`, `nodeCondition.ts`, `neighborPods.ts`). Each takes already-fetched API objects (or a `KubeClient` call wrapped in try/catch at this layer) and returns `{ evidence: EvidenceItem[]; missing: MissingEvidence[] }` fragments, so the mapping logic is unit- and property-testable without any network dependency.
- **trigger.ts**: `selectTrigger(input: TriggerInput): Trigger | null` — a pure function over a small set of booleans/strings derived from the pod state (Requirement 11).
- **redact.ts**: `redact(text: string): { text: string; count: number }`, `redactJsonStrings(value: unknown): { value: unknown; count: number }` plus `REDACTION_RULES_VERSION`. Pure, synchronous, dependency-free. `redactJsonStrings` walks parsed JSON and applies `redact` to string values only.
- **assemble.ts**: `buildBundle(parts): EvidenceBundle` — redacts evidence (parsed-JSON redaction for `event` items, text redaction for the rest), assigns evidence IDs in capture order, computes the manifest with `hashContent`, and totals the redaction count.
- **write.ts**: `writeBundleFile(path: string, bundle: EvidenceBundle): Promise<void>` — the only module that touches the filesystem for output.

### Why this split

Every requirement that says "the Collector SHALL" do a mapping or a selection (Requirements 3–13) is implemented as a pure function over plain data. Only `kubeClient.ts` and `write.ts` touch the outside world. This lets almost all of Requirement 16's property-based tests run against in-memory generated data with zero mocking ceremony, and keeps the one genuinely stateful path (`collect.ts`'s call sequence into `KubeClient`) covered by the smaller set of unit tests that use a mocked `KubeClient` shaped like the `fixtures/` data.

## Components and Interfaces

All schema types below are imported from `@spectral/schema` (`packages/schema/src/index.ts`) and never redefined.

```typescript
import type {
  EvidenceBundle, EvidenceItem, MissingEvidence, EvidenceKind, Trigger, Timing,
  PodInfo, Manifest, Redaction, EventContent,
} from "@spectral/schema";
import { hashContent, parseBundle, verifyManifest, SCHEMA_VERSION } from "@spectral/schema";
```

### `kubeClient.ts`

```typescript
export interface KubeClient {
  getPod(namespace: string, name: string): Promise<V1Pod | PodNotFound>;
  getPodLog(namespace: string, podName: string, container: string, opts: { previous: boolean; tailLines: number }): Promise<string>;
  listEvents(namespace: string): Promise<CoreV1Event[]>;
  getReplicaSet(namespace: string, name: string): Promise<V1ReplicaSet>;
  getDeployment(namespace: string, name: string): Promise<V1Deployment>;
  listReplicaSetsOwnedBy(namespace: string, deploymentUid: string): Promise<V1ReplicaSet[]>;
  getNode(name: string): Promise<V1Node>;
  listPods(namespace: string): Promise<V1Pod[]>;
}

export type PodNotFound = { notFound: true };

export function createKubeClient(context: string): KubeClient;
```

`V1Pod`, `CoreV1Event`, `V1ReplicaSet`, `V1Deployment`, `V1Node` are the `@kubernetes/client-node` types; the Collector reads from them but never writes schema types to its own request parameters. `createKubeClient` selects the context, matching `kc.setCurrentContext(context)` on `@kubernetes/client-node`'s `KubeConfig`, and throws a typed `ContextNotFoundError` if the context is absent from the kubeconfig (Requirement 2.6). Log retrieval uses `CoreV1Api.readNamespacedPodLog` with `previous` and `tailLines` parameters; a `previous: true` call against a container with no prior instance, or any API error, rejects with an object carrying a `reason` string pulled from the Kubernetes `ApiException`/`HttpError` body — this is what `logs.ts` turns into an `Unavailable_Log` entry (Requirement 5.4).

### `trigger.ts`

```typescript
export interface TriggerInput {
  podExists: boolean;
  hasImagePullWaiting: boolean;  // any container waiting with ErrImagePull or ImagePullBackOff
  hasLastStateTerminated: boolean;
  podPhaseFailed: boolean;
}

export function selectTrigger(input: TriggerInput): Trigger | null;
```

Implements the fixed precedence of Requirement 11.5: `pod_deleted` → `image_pull_failure` → `container_terminated` → `pod_failed` → `null` (no rule applies, Requirement 11.6).

### `redact.ts`

```typescript
export const REDACTION_RULES_VERSION: string; // non-empty, e.g. "1"

export interface RedactResult { text: string; count: number }

export function redact(text: string): RedactResult;
```

```typescript
// Walks a parsed JSON value. Redacts string VALUES only (never object keys),
// recursing into arrays and objects. Non-string leaves are returned unchanged.
// The returned count is the sum of redact() counts over all string values.
export function redactJsonStrings(value: unknown): { value: unknown; count: number };
```

`redactJsonStrings` is the only redaction path for `event` evidence. Callers parse the content, call `redactJsonStrings`, and serialize with `JSON.stringify`. Because only string values are replaced and `[REDACTED:<type>]` contains no characters that need escaping beyond what `JSON.stringify` handles, the output is always valid JSON with the same shape (Requirement 13.8). Idempotence follows from `redact` being idempotent on each string (Requirement 13.7).

Internally, `redact` applies five ordered regex rules — AWS access key ID, bearer token, JWT, `password=`/`token=`/`secret=`/`api_key=` assignment value, PEM private key block — each replacing a match with `[REDACTED:<type>]` (Requirement 13.1–13.2) and incrementing `count` once per replacement (13.3). Rules run left-to-right over the string in a single pass per rule, each on the output of the previous rule, so an already-redacted placeholder cannot itself be re-matched by a later rule (this is what makes idempotence hold — see Correctness Properties).

### `capture/*.ts`

Each capturer exports a function of the shape:

```typescript
export interface CaptureResult { evidence: Omit<EvidenceItem, "id">[]; missing: MissingEvidence[] }

export function captureContainerStatuses(pod: V1Pod, initContainers: boolean): CaptureResult;
export function captureLogs(client: KubeClient, namespace: string, pod: V1Pod, tailLines: number): Promise<CaptureResult>;
export function captureEvents(client: KubeClient, namespace: string, pod: V1Pod | PodNotFound, podName: string): Promise<CaptureResult>;
export function capturePodSpec(pod: V1Pod): CaptureResult;
export function captureRollout(client: KubeClient, namespace: string, pod: V1Pod | PodNotFound, deploymentName: string | undefined): Promise<CaptureResult>;
export function captureNodeCondition(client: KubeClient, pod: V1Pod | PodNotFound): Promise<CaptureResult>;
export function captureNeighborPods(client: KubeClient, namespace: string, podName: string): Promise<CaptureResult>;
```

Each returns `Omit<EvidenceItem, "id">` because IDs are assigned centrally, in capture order, by `assemble.ts` (Requirement 3.1). Each function builds its `content` as plain text or, for `event`/`pod_spec`/`rollout`/`container_status`/`neighbor_pod`/`node_condition`, as `JSON.stringify` of a content object; `captureEvents` additionally shapes its content to satisfy `EventContent` structurally (type, reason, message, firstTimestamp, lastTimestamp, eventTime) before serializing (Requirement 6.4–6.5). Capturers receive a `KubeClient` and never import `@kubernetes/client-node`. `captureEvents` emits unredacted, valid-JSON `event` content; redaction of that content happens afterwards in `buildBundle` on the parsed object, never on the serialized text.

### `assemble.ts`

```typescript
export interface AssembleInput {
  schemaVersion: typeof SCHEMA_VERSION;
  bundleId: string;
  collectedAt: string;
  cluster: string;
  namespace: string;
  pod: PodInfo;
  trigger: Trigger;
  rawEvidence: Omit<EvidenceItem, "id">[];     // in capture order, pre-redaction
  missingEvidence: MissingEvidence[];          // pre-redaction reasons
}

export interface AssembleOutput { bundle: EvidenceBundle; redactedCount: number }

export function buildBundle(input: AssembleInput): AssembleOutput;
```

`buildBundle` is the single place that: (1) redacts every evidence `content` and every `missingEvidence[].reason`, summing counts into `redactedCount` (Requirement 13.4, 13.6). For `kind === "event"`, it does `JSON.parse(content)`, `redactJsonStrings`, then `JSON.stringify`, and it never applies `redact()` to the serialized text (Requirement 13.8). If an `event` content string fails `JSON.parse`, that is a programming error: `buildBundle` throws a typed `EventContentError`, and `runCollection` returns `{ ok: false, step: "assemble", ... }` without writing a file. All other kinds and all missing-evidence reasons use `redact()` directly; (2) assigns sequential IDs `E001, E002, …` to `rawEvidence` in array order (Requirement 3.1); (3) computes `manifest.entries` with `hashContent` over the **redacted** content (Requirement 14.1, 13.5); (4) returns the full `EvidenceBundle` object, unvalidated. `collect.ts` then runs `parseBundle`/`verifyManifest` on the result before writing (Requirement 14.3).

### `cli.ts`

```typescript
export interface CliOptions {
  context: string; namespace: string; pod: string;
  deployment?: string; out?: string; logTail: number;
}

export function parseCliArgs(argv: string[]): CliOptions;              // throws CliUsageError
export function defaultOutputPath(podName: string, collectedAt: string): string;
export async function main(argv: string[]): Promise<number>;           // returns exit code
```

`main` is the only function that prints to stdout/stderr and sets an exit code; it is a thin composition of `parseCliArgs`, `createKubeClient`, `runCollection`, and `writeBundleFile`, so tests exercise `runCollection` directly instead of spawning a process.

### `collect.ts`

```typescript
export type CollectionResult =
  | { ok: true; bundle: EvidenceBundle; redactedCount: number }
  | { ok: false; step: string; message: string };

export async function runCollection(opts: CliOptions, client: KubeClient): Promise<CollectionResult>;
```

`runCollection` resolves the pod, falls into deleted-pod mode on not-found (Requirement 12), calls each capturer (catching per-kind failures into `MissingEvidence`, Requirement 15.1), selects the Trigger, calls `buildBundle`, then `parseBundle`/`verifyManifest`. On any hard failure (missing context, unreachable API, no Trigger rule applies, validation failure) it returns `{ ok: false, step, message }` instead of throwing, so `main` can report "the failed step" per Requirement 1.8.

## Data Models

The Collector introduces no new persisted data types. It produces exactly one `EvidenceBundle` (from `@spectral/schema`) per run and writes it as UTF-8 JSON. Internal-only types (`KubeClient`, `TriggerInput`, `CaptureResult`, `CliOptions`, `CollectionResult`, `RedactResult`) are Collector-local and are never part of the on-disk or cross-package contract; they carry plain `@kubernetes/client-node` API objects in, and schema-typed fragments out.

```mermaid
classDiagram
    class CliOptions
    class KubeClient
    class CaptureResult {
      +evidence: EvidenceItem[]
      +missing: MissingEvidence[]
    }
    class AssembleInput
    class EvidenceBundle
    CliOptions --> KubeClient : creates
    KubeClient --> CaptureResult : feeds capturers
    CaptureResult --> AssembleInput : aggregated
    AssembleInput --> EvidenceBundle : buildBundle()
    EvidenceBundle --> EvidenceBundle : parseBundle + verifyManifest
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Redaction leaves no seeded secret in the output

For any random text and any secret value matching one of the five Secret_Types (AWS access key ID, bearer token, JWT, `password=`/`token=`/`secret=`/`api_key=` assignment, PEM private key block) embedded at any position in that text, the text produced by `redact` SHALL NOT contain the seeded secret value, and SHALL contain the Redaction_Placeholder for that Secret_Type. For `event` Evidence_Items, redaction SHALL be applied to the parsed JSON object (string values only) and the result re-serialized with `JSON.stringify`, never to the serialized text; this case is covered by Property 11.

**Validates: Requirements 13.1, 13.2, 16.6**

### Property 2: Redaction is idempotent

For any text, applying `redact` to the output of `redact` SHALL yield the same text and SHALL add zero to the redaction count.

**Validates: Requirements 13.7, 16.7**

### Property 3: Total redaction count equals total replacements

For any randomly generated set of mocked Kubernetes API responses collected into a Bundle, the `redaction.redactedCount` field of the resulting Bundle SHALL equal the sum of the replacement counts returned by every `redact` call made while building that Bundle (across evidence content and missing-evidence reasons).

**Validates: Requirements 13.3, 13.6, 16.9**

### Property 4: Assembled bundles always pass validation and round-trip through disk

For any randomly generated set of mocked Kubernetes API responses (including any combination of present/absent containers, logs, events, rollout data, node data and neighbor pods, and any selected Trigger), the Bundle produced by `runCollection` SHALL pass `parseBundle` and then `verifyManifest`. For any Bundle that passes both, writing it to a file and reading that file back SHALL also pass `parseBundle` and `verifyManifest` (round-trip).

**Validates: Requirements 3.1, 11.7, 14.1, 14.2, 14.3, 14.7, 16.8**

### Property 5: Timing reflects whether a termination was observed

For any set of captured evidence and any boolean indicating whether a container termination was observed in the Target_Pod, every Evidence_Item's Timing SHALL be `after_termination` when a termination was observed and `unknown` otherwise.

**Validates: Requirements 3.4, 3.5**

### Property 6: Log outcomes map to distinct, correctly-shaped records

For any simulated log request outcome — success with non-empty text, success with empty text, or API error (including "no previous container") — the Collector SHALL produce exactly one of: a `current_logs`/`previous_logs` Evidence_Item with that text (non-empty case), or a Missing_Evidence_Entry whose reason is exactly `container <name> produced no output` (empty case), or a Missing_Evidence_Entry whose reason begins with `logs unavailable for container <name>:` followed by the reported API reason (error case). The empty-case and error-case reason strings SHALL never be equal for the same container name.

**Validates: Requirements 5.3, 5.4, 5.5, 16.4**

### Property 7: Event ordering and timestamp fallback

For any set of generated event-like records, each having at least one of `firstTimestamp`, `lastTimestamp`, `eventTime` set or none set: when all three are absent, the Collector SHALL use `metadata.creationTimestamp` as `firstTimestamp`; the resulting ordered list of `event` Evidence_Items SHALL be sorted by each event's earliest available timestamp, then by event name, and SHALL contain no event for which no absolute timestamp could be determined (such events are omitted and instead recorded as Missing_Evidence_Entry per Requirement 6.7).

**Validates: Requirements 6.5, 6.6, 6.7, 6.9**

### Property 8: Rollout ordering and change-cause default

For any generated list of ReplicaSet-like records with revision annotations, the Collector SHALL order them in the `rollout` content by revision, newest first, and SHALL record `null` for the change cause of any record lacking the `kubernetes.io/change-cause` annotation.

**Validates: Requirements 8.5, 8.6**

### Property 9: Trigger precedence is total and deterministic

For any combination of the four TriggerInput flags (`podExists`, `hasImagePullWaiting`, `hasLastStateTerminated`, `podPhaseFailed`), `selectTrigger` SHALL return the Trigger of the first matching rule in the fixed order `pod_deleted`, `image_pull_failure`, `container_terminated`, `pod_failed`, or `null` when `podExists` is true and no other flag is set.

**Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.6**

### Property 10: Partial capture failures are isolated and recorded

For any non-empty subset of evidence kinds configured to fail in a simulated collection run, `runCollection` SHALL still produce a Bundle, SHALL record a Missing_Evidence_Entry for every kind in that subset whose reason contains the simulated API reason text (after redaction), and SHALL still capture every evidence kind not in that subset.

**Validates: Requirements 15.1, 15.3**

### Property 11: Event redaction preserves valid JSON and removes seeded secrets

For any randomly generated event object satisfying `EventContent`, with a seeded secret of any Secret_Type (including PEM blocks containing newlines and secrets adjacent to quotes or backslashes) embedded in any string value of any field, the content produced for that `event` Evidence_Item by `buildBundle` SHALL (a) parse as JSON, (b) satisfy `EventContent`, (c) contain no seeded secret value in any string field, and (d) contribute to `redaction.redactedCount` exactly the number of replacements made across its string values. Object keys SHALL be unchanged.

**Validates: Requirements 13.2, 13.4, 13.5, 13.6, 13.8, 6.4**

### Reflection on redundant properties

Several narrower structural checks were folded to avoid redundancy:

- Evidence-ID uniqueness/no-gaps, manifest-to-evidence correspondence, and the image-pull-failure completeness rule (Requirements 3.1, 11.7, 14.2) are all enforced by `EvidenceBundle`'s `superRefine` in `packages/schema`, which Property 4 already exercises end-to-end through `parseBundle`. A separate property restating these would only re-test the schema package.
- The JSON-validity-after-redaction check for event content (Requirement 13.8) is a standalone property (Property 11) because it exercises a different code path (`redactJsonStrings` on parsed objects) and different generators (structured event objects) than Property 1 (free text). Property 1 refers to it for the `event` case.
- Property 3 (redactedCount accounting) and Property 4 (full bundle validity) are kept distinct because they check different things — arithmetic bookkeeping versus schema/manifest validity — even though both run over the same kind of generated input.

## Error Handling

| Failure | Requirement | Behavior |
|---|---|---|
| Missing `--context`/`--namespace`/`--pod` | 1.5 | Print message naming the missing option; exit non-zero before any cluster call |
| `--log-tail` not a positive integer | 1.6 | Print message stating accepted range; exit non-zero |
| Unknown option/subcommand | 1.7 | Print usage message; exit non-zero |
| Context not in kubeconfig | 2.6 | Exit non-zero with message naming the context; no cluster calls attempted |
| Per-kind read failure (container status, logs, events, rollout, node, neighbors) | 4.7, 5.4, 8.8, 9.4, 10.5, 15.1 | Catch at the capturer boundary, add a `MissingEvidence` entry with redacted API reason text, continue with remaining kinds |
| Kubernetes API unreachable / auth rejected | 15.2 | Exit non-zero with a message stating the cause; no file written |
| Pod exists but no Trigger rule applies | 11.6 | Exit non-zero with a message stating no failure condition was found; no file written |
| `parseBundle` or `verifyManifest` reports issues | 14.4 | Print every reported issue; exit non-zero; no file written |
| Output file cannot be written | 1.8, 14.6 | Exit non-zero with a message including the path and the OS-reported reason |
| Non-not-found error reading the Target_Pod | 12.8 | Exit non-zero with a message including the reported reason; no file written |

`runCollection` never throws for an expected failure path; it returns a discriminated `CollectionResult`. Only truly unexpected exceptions (programming errors) propagate as thrown errors, and `main` catches those as a final backstop, prints the message, and exits non-zero — this keeps the "name the failed step" requirement (1.8) satisfiable from a typed result in the common case.

## Testing Strategy

**Unit tests** (Vitest, colocated next to source per the repo convention):
- `cli.test.ts`: argument parsing errors (missing required option, bad `--log-tail`, unknown option/subcommand), default output path format.
- `trigger.test.ts`: one example per Trigger plus the no-failure case (Requirement 16.2).
- `collect.test.ts` with a mocked `KubeClient`: the deleted-pod path (events by name, optional rollout, `MissingEvidence` for container status/logs/pod_spec/node_condition) (16.3); the `ImagePullBackOff` container-status capture case and the no-status-reported `MissingEvidence` case (16.5); responses shaped like `fixtures/image-ghost.json`, `fixtures/oom-ghost.json`, `fixtures/probe-ghost.json` (16.1).
- `logs.test.ts`: the Unavailable_Log vs Empty_Log distinction with a mocked API reason string (16.4), covered also by Property 6.
- `kubeClient.test.ts`: context-not-found behavior (Requirement 2.6) using only a sample in-memory kubeconfig string loaded with `KubeConfig.loadFromString`. It makes no network calls and reads no files from the user's home directory.
- `boundary.test.ts`: a lint-style check that reads every `.ts` file under `packages/collector/src` and asserts that `@kubernetes/client-node` is imported only in `kubeClient.ts` (`import type` of it is also confined to `kubeClient.ts`). Every other module must import its Kubernetes types from `./kubeClient`. A second assertion checks that no source file calls `create`, `patch`, `replace`, `delete` or `connect` API methods (Requirement 2.1).
- `redact.test.ts`: examples for `redactJsonStrings`, including a PEM block with escaped newlines inside an event `message`, a secret adjacent to a closing quote, and a secret-looking object key that is left unchanged.
- `rbac.test.ts`: static assertion that `demo/rbac/collector-readonly.yaml` grants only `get`/`list` on the six named resources and contains no `secrets` rule (Requirement 2.3, 2.4) — a fixed-file example test, not PBT.

**Property tests** (Vitest + fast-check, ≥100 runs each, colocated next to the source they cover, tagged with the design property they validate):

| File | Property |
|---|---|
| `redact.property.test.ts` | Property 1 (no-leak in free text), Property 2 (idempotence), Property 11 (random event objects with seeded secrets in any string field; `buildBundle` output parses, satisfies `EventContent`, and contains no seed) |
| `assemble.property.test.ts` | Property 3 (redactedCount accounting), Property 4 (bundle validity + disk round-trip) |
| `trigger.property.test.ts` | Property 5 (timing), Property 9 (trigger precedence) |
| `logs.property.test.ts` | Property 6 (log outcome mapping) |
| `events.property.test.ts` | Property 7 (event ordering/fallback) |
| `rollout.property.test.ts` | Property 8 (rollout ordering/change-cause default) |
| `collect.property.test.ts` | Property 10 (partial-failure isolation) |

Each property test is tagged in a comment as:
`// Feature: collector, Property N: <property text>`

Generators build on the patterns already in `packages/schema/src/arbitraries.ts` (e.g. `validBundleArb`, the tamper helpers) where a Collector-side bundle needs to resemble a schema-valid shape, and add Collector-local arbitraries for Kubernetes API object fragments (container statuses, log outcomes, event records, ReplicaSet annotations) and for secret-seeded text (one arbitrary per Secret_Type, embedding a known-bad value at a random offset in random surrounding text).

**Integration test**: `e2e.test.ts`, gated on `process.env.SPECTRAL_E2E === "1"` (16.10, 16.11), runs `spectral collect` against the kind cluster context `kind-spectral-evidence` using the `demo/grimstone` manifests, and validates the written file with `parseBundle` and `verifyManifest`. Skipped otherwise.

**No real cluster access in tests**: every unit and property test that exercises capturers, `collect.ts` or `assemble.ts` supplies a mock `KubeClient`; none constructs the real client. Only `e2e.test.ts`, gated on `SPECTRAL_E2E=1`, reaches a cluster. `boundary.test.ts` (above) enforces that no module other than `kubeClient.ts` can reach the library.

All test data is synthetic, drawn from `fixtures/` or generated by fast-check; no real cluster data is used (16.12). RBAC and E2E tests validate against the demo kind cluster only, per the `security` steering rule against mutating cluster state — the Collector's own RBAC (`get`/`list` only) makes accidental mutation impossible even under test.
