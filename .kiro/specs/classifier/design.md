# Design Document

## Overview

The Classifier is a pure, synchronous TypeScript library in `packages/classifier` (`@spectral/classifier`). Its entry point is `classify(bundle: EvidenceBundle): Findings`. It runs six deterministic Rules against the Bundle's evidence, builds cited Claims, derives a Verdict, and lists everything the evidence cannot establish. It never throws for a valid Bundle, isolates each Rule so that one failing Rule cannot take down the others, never calls out, and imports only from `@spectral/schema`, `zod`, and its own modules, so it can run inside the browser-hosted UI.

This spec also adds two things to `packages/schema`, since both the Classifier and the future Investigator need them:

1. `validateCitations(bundle, claims)` — the shared citation check (Requirement 3).
2. A `./testing` subpath export (`@spectral/schema/testing`) that publishes `packages/schema/src/arbitraries.ts` without touching the main entry point (Requirement 19).

Everything else — Claim, Citation, ClaimLevel, EvidenceBundle, EvidenceItem — is imported from `@spectral/schema`, never redefined.

## Architecture

```mermaid
flowchart TD
    B[EvidenceBundle] --> P[Per-kind content parsers<br/>container_status / event / rollout / node_condition]
    P --> R1[oom rule]
    P --> R2[probe rule]
    P --> R3[image rule]
    P --> R4[rollout rule]
    P --> R5[node-memory rule]
    P --> R6[deleted rule]
    B --> R6
    R1 & R2 & R3 & R4 & R5 & R6 --> A[assembleFindings]
    B --> ME[missingEvidence + deleted-pod gaps]
    ME --> A
    A --> V[deriveVerdict]
    V --> F[Findings]
    A --> F
```

Each Rule is a small pure function of the Bundle. The six Rule modules keep their own return shapes (see "Rule modules and the registry"). `src/rules/registry.ts` wraps each one into a `NamedRule` whose `run` returns the uniform `RuleOutput`. `classify` runs all six `NamedRule`s independently and in isolation: each `run` call is wrapped on its own, so a throwing Rule loses only its own output (Requirement 13.6 to 13.8). There is no catch around the whole classification. No Rule result may depend on the *absence* of an item, only on the presence of supporting items (Requirement 15.5). `classify` then:

1. Collects the Claims of the Rules that did not throw, each tagged with its Rule's `id`.
2. Derives the Verdict from the Category_Rule Claims and the `DELETED` candidate of the Rules that did not throw (Requirement 12).
3. Builds `cannotEstablish` from `missingEvidence`, Challenge_Removals, deleted-pod gaps, the rollout notes, and one `rule <name> could not be evaluated` entry per Rule that threw (Requirements 8, 10, 11, 13).
4. Sorts `claims` by Level then `id`, and sorts/dedupes `cannotEstablish` (Requirements 1.6, 11.4).

No Rule reads another Rule's output. This keeps Requirement 14 (determinism / order-independence) trivial: each Rule only scans `bundle.evidence` by content, never by array index, and the final sort removes any dependency on input order.

### Module layout

```
packages/classifier/src/
  index.ts                 # public API: classify, Findings (and its type) only
  findings.ts               # Findings zod schema + type, Verdict type
  classify.ts                # classify(bundle) and internal classifyWith(bundle, rules)
  content/
    containerStatus.ts       # zod schema + safe parse for container_status content
    event.ts                 # zod schema + safe parse for event content (reuses schema's EventContent shape via duck-typed fields it needs)
    rollout.ts                # zod schema + safe parse for rollout content
    nodeCondition.ts          # zod schema + safe parse for node_condition content
  rules/
    oom.ts
    probe.ts
    image.ts
    rollout.ts
    nodeMemory.ts
    deleted.ts
    registry.ts              # RULES: NamedRule[], wrappers adapting each Rule to RuleOutput
    types.ts                 # RuleId, RuleResult, VerdictCandidate, RuleOutput, NamedRule, DeletedRuleResult
  cannotEstablish.ts         # buildCannotEstablish(bundle, { notes?, failedRules? }), note constants
  verdict.ts                 # deriveVerdict(candidates: VerdictCandidate[]): Verdict
  time.ts                    # strict ISO-8601 UTC parse (reject non-parsing timestamps per 13.5)
  index.test.ts, rules/*.test.ts, rules/*.property.test.ts, ...
```

Each test file sits next to the source file it covers (structure steering), e.g. `rules/oom.ts` + `rules/oom.test.ts`.

## Components and Interfaces

### `classify(bundle: EvidenceBundle): Findings`

```ts
export type RuleId = "oom" | "probe" | "image" | "rollout" | "node-memory" | "deleted";

export type VerdictCandidate = { category: Verdict; level: ClaimLevel };

// Uniform output of every NamedRule. Internal, not exported from index.ts.
export type RuleOutput = {
  claim?: RuleResult;                    // at most one Claim per Rule
  verdictCandidate?: VerdictCandidate;   // Category_Rules and `deleted`; never `node-memory`
  notes?: string[];                      // cannotEstablish entries owned by the Rule (rollout notes)
};
export type NamedRule = { readonly name: RuleId; readonly run: (bundle: EvidenceBundle) => RuleOutput };

// src/rules/registry.ts: oom, probe, image, rollout, node-memory, deleted wrappers
export const RULES: readonly NamedRule[];

// src/classify.ts. Internal, parameterized by the Rule list. Not exported from index.ts.
export function classifyWith(bundle: EvidenceBundle, rules: readonly NamedRule[]): Findings {
  const outputs: RuleOutput[] = [];
  const failedRules: string[] = [];
  for (const rule of rules) {
    let output: RuleOutput;
    try {
      output = rule.run(bundle);
    } catch {
      failedRules.push(rule.name); // output of this Rule is dropped entirely
      continue;
    }
    outputs.push(output);
  }
  const claims = outputs.flatMap((o) => (o.claim ? [toClaim(o.claim)] : [])).sort(byLevelThenId);
  const candidates = outputs.flatMap((o) => (o.verdictCandidate ? [o.verdictCandidate] : []));
  const notes = outputs.flatMap((o) => o.notes ?? []);
  return Findings.parse({
    verdict: deriveVerdict(candidates),
    claims,
    cannotEstablish: buildCannotEstablish(bundle, { notes, failedRules }),
  });
}

export function classify(bundle: EvidenceBundle): Findings {
  return classifyWith(bundle, RULES);
}
```

Isolation details:

- The `try`/`catch` wraps exactly one `rule.run(bundle)` call. There is no `try`/`catch` around `classifyWith` as a whole. `Findings.parse` stays outside any catch, so a bug in assembly or a schema violation surfaces as a thrown error in tests instead of being hidden.
- A Rule that throws contributes nothing: no Claim, no Verdict candidate, no notes. The `deleted` Rule's `verdictCandidate` is part of its `RuleOutput`, so a `deleted` failure drops the `DELETED` candidate with it (Requirement 13.8).
- `failedRules` holds the bare Rule names. `buildCannotEstablish` turns each into `rule <name> could not be evaluated`, where `<name>` is `NamedRule.name`, and the entry passes through the same dedupe and sort as every other `cannotEstablish` entry (Requirement 11.4).
- For every valid Bundle, no Rule throws, so no such entry appears (Requirement 13.9, Property 1).
- `classifyWith` and `NamedRule` are internal. `index.ts` exports only `classify` and `Findings` (Requirement 13.10, 18.3). Tests import `classifyWith` from `./classify.js` and inject a Rule whose `run` throws.

`bundle` is never mutated: every Rule reads `bundle.pod` / `bundle.evidence` / `bundle.missingEvidence` / `bundle.trigger` only, and `classifyWith` builds new arrays/objects for its output (Requirement 1.7).

### Rule modules and the registry

The six Rule modules keep their own return shapes. `src/rules/registry.ts` adapts each to `RuleOutput` and exports `RULES` (`NamedRule[]`). None of these types is exported from `index.ts`.

```ts
export type RuleResult = {
  id: RuleId;
  level: ClaimLevel;
  text: string;
  citations: Citation[];      // always non-empty
  category?: Verdict;         // set by Category_Rules only; absent for node-memory
};
```

| Module | Function | Returns | Registry wrapper |
|---|---|---|---|
| `rules/oom.ts` | `oomRule(bundle)` | `RuleResult \| undefined` | `fromResult` |
| `rules/probe.ts` | `probeRule(bundle)` | `RuleResult \| undefined` | `fromResult` |
| `rules/image.ts` | `imageRule(bundle)` | `RuleResult \| undefined` | `fromResult` |
| `rules/rollout.ts` | `rolloutRule(bundle)` | `{ result?: RuleResult, noChangeCause: boolean, ownershipUnestablished: boolean }` | `fromResult(result)` plus `notes` |
| `rules/nodeMemory.ts` | `nodeMemoryRule(bundle)` | `RuleResult \| undefined` | `fromResult` |
| `rules/deleted.ts` | `deletedRule(bundle)` | `{ claim?: RuleResult, verdictCandidate: boolean }` | custom |

The wrappers in `registry.ts`:

- `fromResult(r)` returns `{}` for `undefined`. Otherwise it returns `{ claim: r }` and adds `verdictCandidate: { category: r.category, level: r.level }` when `r.category` is set. `node-memory` sets no `category`, so it yields a Claim and no Verdict candidate (Requirements 9.4, 12.1).
- The `rollout` wrapper spreads `fromResult(o.result)` and sets `notes`: `NO_CHANGE_CAUSE_ENTRY` (`rollout: no release change cause recorded`) when `noChangeCause` is true, and `OWNERSHIP_UNESTABLISHED_ENTRY` (`rollout ownership could not be established`) when `ownershipUnestablished` is true. Both constants live in `cannotEstablish.ts`.
- The `deleted` wrapper sets `claim` when the Rule returned one, and sets `verdictCandidate: { category: "DELETED", level: "confirmed" }` when `verdictCandidate` is true or a Claim exists.

A Rule returns no Claim when it has nothing to claim (Requirements 5.4 with no evidence, 7.4, 8.7, 10.6). `RuleResult.citations` is always non-empty, which satisfies Requirement 4.1 structurally.

### Content parsers (`content/*.ts`)

Each parser is a Zod schema (`z.looseObject` to tolerate extra fields, consistent with `EventContent` in `packages/schema`) plus a `safeParseX(content: string): X | undefined` wrapper that returns `undefined` on JSON parse failure or schema mismatch (Requirement 13.2, 13.3, 5.7). Rules call these wrappers and skip items that fail to parse — they never throw.

```ts
// content/containerStatus.ts
export const ContainerStatusContent = z.looseObject({
  name: z.string(),
  state: z.looseObject({ terminated: TerminatedBlock.optional(), waiting: WaitingBlock.optional() }).partial().optional(),
  lastState: z.looseObject({ terminated: TerminatedBlock.optional() }).partial().optional(),
  restartCount: z.number().optional(),
});
export function safeParseContainerStatus(content: string): ContainerStatusContent | undefined { ... }
```

`event` content reuses the same shape the schema package already validates (`type`, `reason`, `message`, `firstTimestamp`) but the Classifier defines its own minimal Zod schema for it per Requirement 13.2 ("content ... parsed with Zod schemas defined in `packages/classifier`") rather than importing `EventContent`, which `packages/schema/src/index.ts` does not export.

### Rules (`rules/*.ts`)

Each Rule function takes the `EvidenceBundle`. Return shapes are listed in "Rule modules and the registry".

- **`oom.ts`** — scans `container_status` items. For each, parses content; checks `lastState.terminated` then `state.terminated` for `reason === "OOMKilled"` (confirmed) else `exitCode === 137` (probable). Across all qualifying items, keeps the highest Level (Requirement 5.6) and cites the item with lexicographically first `id` among those supporting that Level (Requirement 4.6).
- **`probe.ts`** — scans `event` items for a liveness `Unhealthy` (`message` starts with `"Liveness probe failed"`, excluding `"Readiness probe failed"` per 6.5) and a `Killing` event whose `message` mentions the failed liveness probe (6.7). Also scans `current_logs`/`previous_logs` for `kube-probe` + `404` lines. Combines per 6.1–6.4, never emitting `confirmed` from logs alone (6.6).
- **`image.ts`** — scans `container_status.waiting.reason` for `ErrImagePull`/`ImagePullBackOff`, and `event.message` containing `"Failed to pull image"`. Cites both when both are present (7.3); treats `reason: "Failed"` with unrelated message as no match (7.5).
- **`rollout.ts`** (the most complex) — see below.
- **`nodeMemory.ts`** — scans `node_condition` items for a `MemoryPressure` condition; on disagreement picks the item whose `id` sorts first (9.3). Never sets a `category`, so it yields no Verdict candidate (9.4). The Citation quote is the Condition_Quote (9.5 to 9.7): the substring of the raw `content` from the `"type": "MemoryPressure"` text through the `"status": "<value>"` text of the same condition. In the real E010 content this is `"type": "MemoryPressure",\n      "status": "False"`, which excludes the `DiskPressure`, `PIDPressure` and `Ready` conditions. A bare `"status": "False"` is never used, because it also matches those other conditions. The Rule finds the `type` key with a regex, takes the span up to the closing `}` of that condition object, and matches the `status` key inside it. If the substring cannot be located in the raw content, the item supplies no evidence.
- **`deleted.ts`** — returns `{ claim?, verdictCandidate }`, where `verdictCandidate` is `bundle.trigger === "pod_deleted"`. Looks for an Evidence_Item whose content states the pod no longer exists (e.g., an `event` with a message naming deletion); if none is found, leaves `claim` undefined even though the Verdict candidate from Requirement 10.1 still applies. The candidate and the Claim are separate fields of the result, so that `DELETED` can win the Verdict (10.1) without requiring a cited Claim to exist (10.6) — see "Deleted verdict vs. deleted claim" below.

#### Deleted verdict vs. deleted claim

Requirement 10.1 says the Verdict candidate `DELETED` is set from the trigger alone; Requirement 10.6 says no `deleted` *Claim* is produced without supporting text. These are different things from the same Rule, so `deletedRule` returns two separate fields, which the registry wrapper maps to `RuleOutput`:

```ts
// deletedRule:      verdictCandidate = (trigger === "pod_deleted");  claim = { id: "deleted", ... } when supporting text exists
// registry wrapper: claim passes through; verdictCandidate = { category: "DELETED", level: "confirmed" } when either is present
```

`deriveVerdict` reads only `VerdictCandidate` values. `classifyWith` only collects `claim` when it exists. If the `deleted` Rule throws, both fields are lost together (Requirement 13.8).

#### Rollout rule detail

This Rule implements Owning_ReplicaSet / Release_Item / Failure_Item / Supporting_Failure / Release_Pair / Pair_Seconds exactly as defined in the requirements glossary. A failure pairs only with the release whose ReplicaSet owns the failing pod.

1. Parse the single `rollout` item (if any) into its list of ReplicaSet entries. With no `rollout` item the Rule returns an empty `RuleOutput`; the missing item is listed under Requirement 11.
2. Determine the owning ReplicaSet names from the Bundle (`ownerNames(bundle)`):
   - If `bundle.pod.ownerReferences` has entries of kind `ReplicaSet`, the owner names are their `name` values.
   - Otherwise, if `bundle.trigger === "pod_deleted"`, a ReplicaSet entry named `R` owns the pod when `pod.name` starts with `R + "-"` and the remainder is non-empty and contains no `-`. For `payments-worker-744897fb67-p29tq` that matches `payments-worker-744897fb67` and does not match `payments-worker-df9bb4dff`. The match is a plain string check against the names in the `rollout` item, so no regular expression has to guess where the hash ends.
   - Otherwise there are no owner names.
3. The Owning_ReplicaSet is the ReplicaSet entry whose `name` is in the owner names. If the `rollout` item lists at least one ReplicaSet and none is the Owning_ReplicaSet, ownership is unestablished (Requirement 8.14): the Rule returns no Claim and the note `rollout ownership could not be established`. A ReplicaSet that is not the Owning_ReplicaSet is never read any further, whatever its `creationTimestamp`, `revision` or `changeCause`.
4. The Release_Item is the Owning_ReplicaSet when it has a non-null `changeCause` and a parseable `creationTimestamp`; otherwise there is no Release_Item and no Claim (Requirement 8.15). When every listed ReplicaSet has a null `changeCause`, the Rule also returns the note "no release change cause recorded" (Requirement 8.11).
5. Collect Failure_Items from `event` items (`type === "Warning"` with a parseable `firstTimestamp`) and `container_status` items (`terminated` block in `lastState` or `state` with `exitCode !== 0` and a parseable `finishedAt`).
6. Supporting_Failures are the Failure_Items with `creationTimestamp <= Failure_Time <= creationTimestamp + ROLLOUT_WINDOW_SECONDS` (`ROLLOUT_WINDOW_SECONDS = 600`). The window is inclusive at both ends: a pod cannot fail before its ReplicaSet exists, so a failure in the same second as the creation counts. A Release_Item with zero Supporting_Failures produces no Release_Pair (8.6, 8.7).
7. Among Release_Pairs, select by highest `revision`, tie-broken by ReplicaSet `name` ascending (8.2). When the owner names contain several ReplicaSets, each is evaluated as above; the selection rule picks one.
8. `Pair_Seconds` = whole seconds from the selected pair's `creationTimestamp` to the earliest Supporting_Failure's Failure_Time. It is 0 when the earliest failure is in the creation second.
9. Build the Claim. Citations, in this order: one quoting the owning ReplicaSet `name` value in the `rollout` item's raw content, one quoting the `changeCause` value in the same item, then one per Supporting_Failure quoting its Failure_Time text, with the Supporting_Failure Citations ordered by Evidence_Item `id` ascending (8.3). Text: `` `failures followed ${changeCause} within ${Pair_Seconds} seconds` `` (8.4). Level is always `probable` (8.1, 8.5).

Recomputing everything from the live `bundle` on every call (rather than caching) gives Requirement 8.9 / 15.6 / 15.7 under the Evidence Challenge. Removing a Supporting_Failure shrinks the candidate set the next time `classify` runs. Removing the `rollout` item removes the Release_Item, so no Release_Pair survives (8.10). Ownership comes from `bundle.pod` and `bundle.trigger`, which `withoutEvidence` does not change, so a challenge can never change which ReplicaSet owns the pod.

Expected results on the fixtures (Requirement 16):

| Fixture | Owner source | Owning ReplicaSet | Supporting_Failures | Claim text | Cited evidence |
|---|---|---|---|---|---|
| `grimstone-payments-worker` | `pod.ownerReferences` | `payments-worker-744897fb67` (created 09:42:58Z) | E006 (09:43:31Z), E007 (09:43:33Z), E001 (finishedAt 09:44:07Z) | failures followed release v2.4.0 within 33 seconds | E009 (name, changeCause), E001, E006, E007 |
| same, E006 removed | same | same | E007, E001 | failures followed release v2.4.0 within 35 seconds | E009, E001, E007 |
| `grimstone-deleted-pod` | pod name prefix | `payments-worker-744897fb67` (created 09:42:58Z) | E005 (09:42:58Z), E006 (09:43:00Z) | failures followed release v2.4.0 within 0 seconds | E007 (name, changeCause), E005, E006 |
| same, E006 removed | same | same | E005 | failures followed release v2.4.0 within 0 seconds | E007, E005 |
| same, E005 removed | same | same | E006 | failures followed release v2.4.0 within 2 seconds | E007, E006 |
| same, E005 and E006 removed | same | same | none | no `rollout` Claim | none |

The `node-memory` Claim on `grimstone-payments-worker` is `confirmed` and cites E010 with the Condition_Quote `"type": "MemoryPressure",\n      "status": "False"` (Requirements 9.5, 16.1). The quote contains `MemoryPressure`, so it does not also match the `DiskPressure`, `PIDPressure` or `Ready` conditions of E010.

In both bundles the other ReplicaSet `payments-worker-df9bb4dff` (v2.3.0, created 09:42:55Z) is a decoy. It never becomes a Release_Item.

### `verdict.ts`

```ts
export function deriveVerdict(candidates: readonly { category: Verdict; level: ClaimLevel }[]): Verdict {
  if (candidates.length === 0) return "UNKNOWN";
  const best = highestLevel(candidates);
  if (best.level === "hypothesis") return "UNKNOWN";   // 12.4: nothing above hypothesis
  const tied = candidates.filter((c) => c.level === best.level);
  return pickByPriority(tied, ["OOM", "IMAGE", "PROBE", "DELETED", "ROLLOUT"]); // 12.3
}
```

`deriveVerdict` takes `VerdictCandidate[]` (`{ category, level }`). `node-memory` produces no candidate (12.1). The candidates come from the `verdictCandidate` fields of the Rules that did not throw. The function reads only those, never `evidence`/`missingEvidence` order (12.5).

### `cannotEstablish.ts`

`buildCannotEstablish(bundle, opts?: { notes?: readonly string[]; failedRules?: readonly string[] }): string[]` builds entries from four sources, then dedupes and sorts (11.4):

1. `bundle.missingEvidence` records whose `kind` is in the Requirement 11.1 allow-list (conditionally including `pod_spec` only when `trigger === "pod_deleted"`), formatted as `` `${kind}: ${reason}` `` (11.2). This naturally includes Challenge_Removal entries, since `withoutEvidence` appends a `missingEvidence` record with the `REMOVED_REASON` reason and the removed item's `kind` (11.3, 15.3).
2. Deleted-pod gaps (10.2, 10.3): when `trigger === "pod_deleted"`, one entry per missing `container_status`/`previous_logs`/`current_logs`/`pod_spec` kind not already captured, plus an "exit code/termination reason cannot be established" entry when `container_status` is absent.
3. `opts.notes`, the rollout notes `rollout: no release change cause recorded` (8.11) and `rollout ownership could not be established` (8.14). These originate from the rollout Rule, not from `missingEvidence`, so the registry wrapper returns them in `RuleOutput.notes` and `classifyWith` passes them here. The missing-`rollout`-item entry (8.12) comes from `missingEvidence`.
4. `opts.failedRules`, the names of Rules that threw. Each becomes `rule <name> could not be evaluated` (13.7).

`neighbor_pod` and non-deleted-trigger `pod_spec` records are filtered out (11.6).

### `time.ts`

```ts
export function parseIso(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  // reject anything that isn't a strict ISO-8601 UTC round trip, per 13.5
  return Number.isNaN(d.getTime()) || !ISO_UTC_RE.test(value) ? undefined : d;
}
```

Every Rule that compares timestamps (`oom` exit timing is exempt; `probe`/`rollout` Failure_Time, `rollout` `creationTimestamp`) goes through `parseIso`, so a non-parsing timestamp is silently ignored rather than thrown on (13.5).

### `findings.ts`

```ts
export const Findings = z.strictObject({
  verdict: z.enum(["OOM", "PROBE", "IMAGE", "ROLLOUT", "DELETED", "UNKNOWN"]).max(VERDICT_MAX_LENGTH),
  claims: z.array(Claim),       // Claim imported from @spectral/schema
  cannotEstablish: z.array(z.string()),
});
export type Findings = z.infer<typeof Findings>;
```

(`VERDICT_MAX_LENGTH` is re-imported from `@spectral/schema`; every Verdict literal is well under it, so the `.max` check is a defensive restatement of Requirement 1.4 rather than a new constraint.)

### `validateCitations` (added to `packages/schema`)

New file `packages/schema/src/citations.ts`:

```ts
export type CitationIssue = {
  claimId: string;
  citationIndex: number | null;
  evidenceId: string | null;
  reason: "unknown_evidence" | "quote_not_found" | "no_citations";
};
export type CitationResult = { ok: true } | { ok: false; issues: CitationIssue[] };

export function validateCitations(bundle: EvidenceBundle, claims: readonly Claim[]): CitationResult {
  const byId = new Map(bundle.evidence.map((e) => [e.id, e] as const));
  const issues: CitationIssue[] = [];
  for (const claim of claims) {
    if (claim.citations.length === 0) {
      issues.push({ claimId: claim.id, citationIndex: null, evidenceId: null, reason: "no_citations" });
      continue;
    }
    claim.citations.forEach((citation, citationIndex) => {
      const item = byId.get(citation.evidenceId);
      if (item === undefined) {
        issues.push({ claimId: claim.id, citationIndex, evidenceId: citation.evidenceId, reason: "unknown_evidence" });
        return;
      }
      if (citation.quote === "" || !item.content.includes(citation.quote)) {
        issues.push({ claimId: claim.id, citationIndex, evidenceId: citation.evidenceId, reason: "quote_not_found" });
      }
    });
  }
  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}
```

`includes` is a plain, case-sensitive, non-normalized substring check, which is exactly the Verbatim_Quote definition. The function reads `bundle`/`claims`, allocates new arrays/maps, and never assigns into its inputs, satisfying 3.10. It is exported from `packages/schema/src/index.ts`:

```ts
export { validateCitations, type CitationResult, type CitationIssue } from "./citations.js";
```

### `@spectral/schema/testing` subpath export

`packages/schema/package.json` gains a second `exports` condition and `fast-check` moves from `devDependencies` to `peerDependencies` (plus stays available for the schema package's own tests via `devDependencies`, which pnpm allows for a workspace package that is also its own peer consumer during local dev):

```jsonc
{
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./testing": { "types": "./dist/testing.d.ts", "default": "./dist/testing.js" }
  },
  "peerDependencies": { "fast-check": "^4.11.0" },
  "peerDependenciesMeta": { "fast-check": { "optional": true } },
  "devDependencies": { "fast-check": "^4.11.0", ... }
}
```

A new file `packages/schema/src/testing.ts` re-exports everything the Testing_Entry needs:

```ts
export * from "./arbitraries.js";
```

`tsconfig.build.json` currently excludes `src/arbitraries.ts` from the build (since nothing used to ship it). That exclude is removed, and `src/testing.ts` is added as a normal build input, so `tsc -p tsconfig.build.json` emits `dist/arbitraries.js`, `dist/arbitraries.d.ts`, `dist/testing.js`, `dist/testing.d.ts` (Requirement 19.4):

```jsonc
// tsconfig.build.json
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "noEmit": false },
  "exclude": ["src/**/*.test.ts", "src/test-helpers.ts"]
}
```

`src/index.ts` is untouched beyond what it already has — it never imported `arbitraries.ts` or `fast-check`, so Requirement 19.3 holds by construction. `packages/classifier` imports generators as `import { validBundleArb } from "@spectral/schema/testing";` in its `*.property.test.ts` files, and declares `fast-check` as a dev dependency (19.5).

The Boundary_Test (`packages/classifier`) only scans non-test `.ts` files under `src/`, so test files importing `@spectral/schema/testing` are unaffected (19.7); the Classifier's own `package.json` lists only `@spectral/schema` and `zod` as runtime dependencies (2.4, 19.5).

### `packages/classifier/package.json`

The only new workspace file needed beyond `src/*`, mirroring `packages/schema/package.json`'s shape, since `pnpm-workspace.yaml` already includes `packages/*` (19.8):

```jsonc
{
  "name": "@spectral/classifier",
  "version": "0.1.0",
  "private": true,
  "description": "Deterministic rules that turn an evidence bundle into cited findings.",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest"
  },
  "dependencies": {
    "@spectral/schema": "workspace:*",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@types/node": "^26.6.11",
    "fast-check": "^4.11.0",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

`tsconfig.json`, `tsconfig.build.json`, and `vitest.config.ts` are copied verbatim from `packages/schema` (Requirement 18.1), with `tsconfig.build.json`'s `exclude` set to `["src/**/*.test.ts", "src/**/*.property.test.ts"]`.

## Data Models

No new persisted data model. The Classifier consumes `EvidenceBundle` and produces `Findings`, both Zod-validated. Internal-only types (`RuleResult`, `RuleId`, parsed content shapes) are not exported from `index.ts` (Requirement 18.3) and are implementation detail, not part of the contract `packages/schema` owns.

```mermaid
classDiagram
    class EvidenceBundle {
      +evidence: EvidenceItem[]
      +missingEvidence: MissingEvidence[]
      +trigger: Trigger
    }
    class Findings {
      +verdict: Verdict
      +claims: Claim[]
      +cannotEstablish: string[]
    }
    class Claim {
      +id: string
      +text: string
      +level: ClaimLevel
      +citations: Citation[]
    }
    class RuleResult {
      +id: RuleId
      +level: ClaimLevel
      +text: string
      +citations: Citation[]
    }
    EvidenceBundle --> Findings : classify()
    RuleResult --> Claim : buildClaims()
    Findings --> Claim
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Classify never throws and never skips a Rule

*For any* Bundle that passes `parseBundle`, calling `classify(bundle)` SHALL return a `Findings` value, SHALL NOT throw, and the returned `cannotEstablish` SHALL contain no entry that ends with `could not be evaluated`.

**Validates: Requirements 13.1, 13.9, 17.5**

### Property 2: Findings claims always validate against the Citation_Validator

*For any* Bundle that passes `parseBundle`, calling `validateCitations(bundle, classify(bundle).claims)` SHALL return `{ ok: true }`.

**Validates: Requirements 4.5, 17.2**

### Property 3: Determinism

*For any* Bundle, calling `classify` twice on structurally equal copies of that Bundle SHALL return structurally equal `Findings`.

**Validates: Requirements 14.1**

### Property 4: Evidence-order independence

*For any* Bundle, reordering its `evidence` array (and, independently, reordering its `missingEvidence` array) before calling `classify` SHALL NOT change the returned `Findings`.

**Validates: Requirements 14.2, 14.3**

### Property 5: Noise-line invariance

*For any* Bundle and any Noise_Line appended to a `current_logs` or `previous_logs` item's content, the Verdict returned by `classify` SHALL be unchanged.

**Validates: Requirements 14.4**

### Property 6: Evidence Challenge never raises certainty

*For any* Bundle and any Evidence_Item ID present in that Bundle, for every Claim ID that appears in the Findings of the original Bundle or the Findings of `withoutEvidence(bundle, id)`, the Claim_Rank of that Claim ID in the challenged Findings SHALL be no higher than its Claim_Rank in the original Findings, and the challenged Findings SHALL introduce no Claim ID absent from the original Findings.

**Validates: Requirements 15.1, 15.2**

### Property 7: Rollout claim monotonicity and citation hygiene under challenge

*For any* Bundle and any Evidence_Item ID present in that Bundle, if a `rollout` Claim is present in the Findings of `withoutEvidence(bundle, id)`, that Claim SHALL have Level `probable`, its cited Evidence_Item IDs SHALL NOT include the removed ID, and its Release_Item SHALL be the same Owning_ReplicaSet as in the original Bundle (removal never changes ownership). If no `rollout` Claim is present in the challenged Findings but one was present in the original Findings, that counts as a lowering of Claim_Rank. Removing an Evidence_Item that is neither the `rollout` item nor a Supporting_Failure of the Release_Pair SHALL leave the `rollout` Claim present.

**Validates: Requirements 15.6, 15.7, 8.8, 8.9, 8.10, 8.13**

### Property 8: Rollout claim arithmetic and window

*For any* Bundle, when `classify(bundle).claims` contains a Claim with ID `rollout`, that Claim's cited Evidence_Item IDs SHALL all exist in the Bundle, and the number of seconds stated in its text SHALL equal the whole-second difference between the Owning_ReplicaSet `creationTimestamp` and the earliest cited Failure_Time among its citations. *For any* generated owning ReplicaSet and any Warning event whose Failure_Time lies at offset `d` seconds from the `creationTimestamp`, the event SHALL be cited by the `rollout` Claim if and only if `0 <= d <= 600` (so `d = 0` and `d = 600` are cited, `d = -1` and `d = 601` are not).

**Validates: Requirements 8.3, 8.4, 8.6, 17.8**

### Property 9: Rollout claim names the owning ReplicaSet

*For any* generated Bundle that contains an owning ReplicaSet and any number of decoy ReplicaSets (other names, any `revision`, any `changeCause`, any `creationTimestamp`, including earlier or later and with higher revisions), where ownership is given by `pod.ownerReferences` or, for a `pod_deleted` trigger without ReplicaSet owner references, by the pod-name prefix, if `classify(bundle).claims` contains a `rollout` Claim, then the ReplicaSet name quoted in its Citations and the `changeCause` in its text SHALL be those of the Owning_ReplicaSet, and SHALL NOT be those of any decoy. *For any* generated Bundle whose `rollout` item lists ReplicaSets and none owns the pod, `classify` SHALL return no `rollout` Claim and `cannotEstablish` SHALL contain `rollout ownership could not be established`.

**Validates: Requirements 8.13, 8.14, 17.10**

### Reflection on property consolidation

This design treats "every Claim is cited and Citation_Validator-clean" (4.5) and "the fixture/global version of the same fact" (17.2) as one property (Property 2), since 17.2 is simply 4.5 applied to generated Bundles instead of fixtures — the design's test suite runs Property 2 under generation, which is what 17.2 requires. Determinism (14.1), order-independence (14.2/14.3) and noise invariance (14.4) are kept as three properties (3, 4, 5) rather than merged, because each perturbs the input along a genuinely different axis (identical input twice, reordering, content growth) and collapsing them would hide which axis a future regression breaks. Property 9 is kept separate from Properties 7 and 8 because it varies a different input (who owns the pod, and decoy ReplicaSets) and checks a different fact (attribution), which neither the challenge property nor the arithmetic property would catch: a Claim could have correct seconds and correct citations while naming a decoy release. Monotonicity (15.1/15.2) is kept separate from the rollout-specific monotonicity refinement (15.6/15.7/8.9/8.10) because the general property is about Claim_Rank over *any* Claim ID, while the rollout refinement asserts a structural fact (Level is always `probable`, citations exclude the removed ID) that the general property's rank comparison alone would not catch — a `rollout` claim could satisfy "rank did not rise" while still citing a removed item if Property 6 were the only check. "Never throws" (13.1) and "classify does not throw for generated Bundles" (17.5) are the same property stated twice in the requirements (design-time guarantee vs. test-suite deliverable) and are merged into Property 1, together with the 13.9 guarantee that no Rule fails on a valid Bundle. The injected-failure behavior (13.6 to 13.8) is not universal over generated Bundles, so it is covered by a unit test, not a property.

## Error Handling

The Classifier has no error channel: `classify` returns a `Findings` value for every valid Bundle.

- **A Rule throws** (13.6 to 13.8): `classifyWith` wraps each Rule call in its own `try`/`catch`. The output of that Rule (Claim, Verdict candidate, notes) is dropped, the other Rules' outputs are kept, and `cannotEstablish` gains `rule <name> could not be evaluated`. There is no global `try`/`catch`: errors from `Findings.parse` or from assembly are not swallowed. For valid Bundles the per-Rule handler never runs, which Property 1 checks.
- **Ownership cannot be determined** (8.14): the rollout Rule returns no Claim and the note `rollout ownership could not be established`. The Rule never falls back to the newest or any other ReplicaSet.

- **Malformed item content** (13.2, 13.3, 5.7): each content parser (`content/*.ts`) wraps `JSON.parse` and the Zod `safeParse` in a helper that returns `undefined` on any failure. Rules treat `undefined` as "this item supplies no evidence" and continue with the remaining items — they never propagate a parse exception.
- **Unparseable timestamps** (13.5): `time.ts`'s `parseIso` returns `undefined` for anything that is not a strict ISO-8601 UTC string; Rules that compare times skip Failure_Items/Release_Items whose relevant timestamp doesn't parse, rather than throwing or using an invalid `Date`.
- **Empty bundle** (13.4): every Rule naturally returns `undefined` on an empty `evidence` array (there is nothing to scan), `deriveVerdict` sees no candidates and returns `UNKNOWN`, and `buildCannotEstablish` returns whatever `missingEvidence`-derived entries exist (empty list if `missingEvidence` is also empty).
- **Removed-evidence IDs in citations** (property 7 / 15.7): because Rules recompute their result from the live `bundle.evidence` on every call rather than caching stale Evidence_Item references, a Citation can never point at an ID that is no longer in the Bundle — the Rule simply doesn't see that item.
- **`validateCitations` and `withoutEvidence`** (in `packages/schema`): both already return typed result objects (`CitationResult`, `ChallengeResult`) instead of throwing, consistent with the existing `verifyManifest`/`parseBundle` style in that package; this design's `citations.ts` follows the same convention.
- **Boundary_Test failures** (2.5, 2.6): a static scan (regex/AST-light check over each non-test `.ts` file's import specifiers and identifier usage) that fails the test suite — not a runtime error path — if a source file imports a `node:` builtin or references `fetch`/`XMLHttpRequest`/`WebSocket`/`process`/`Buffer`.

## Testing Strategy

**Unit and fixture tests** (Vitest):
- One `*.test.ts` per Rule module covering each acceptance-criterion example from Requirements 5–10 (e.g., OOMKilled confirmed vs. bare-137 probable, readiness vs. liveness Unhealthy, both/either of liveness+Killing, image pull via waiting-reason vs. event-message, node condition disagreement tie-break, deleted-pod gap listing).
- `classify.test.ts` includes an isolation test built on the internal `classifyWith(bundle, rules)`: it passes the real Rules plus one `NamedRule` whose `run` throws (and, in a second case, a throwing `deleted` Rule on a `pod_deleted` Bundle), and checks that the throwing Rule's Claim and Verdict candidate are gone, that the other Rules' Claims are unchanged, that `cannotEstablish` contains `rule <name> could not be evaluated`, and that `classify` itself is unchanged for the same Bundle. `classifyWith` is imported from `./classify.js` and is not exported from `index.ts`.
- `rules/rollout.test.ts` covers ownership: owner from `ownerReferences`, owner from the pod-name prefix for `pod_deleted`, a decoy ReplicaSet with an earlier creation and higher revision that is never used, unestablished ownership (note, no Claim), a failure at exactly `creation` and `creation + 600` (counted) and at `creation - 1` and `creation + 601` (not counted).
- `rules/nodeMemory.test.ts` covers the Condition_Quote: it contains `MemoryPressure` and its status, is a substring of the raw content, is not a bare `"status": "False"`, and passes `validateCitations`. A check on generated `node_condition` items with several conditions asserts the same (Requirement 17.12).
- `cannotEstablish.test.ts` for Requirement 11's formatting, dedupe, sort and kind allow-list.
- `verdict.test.ts` for Requirement 12's priority tie-break table.
- `index.test.ts` / `fixtures.test.ts` loading each of the five `fixtures/captured/*.json` files with `parseBundle` and asserting the exact Verdict, Claim set, Levels, citation IDs and `cannotEstablish` entries listed in Requirement 16, including the two `withoutEvidence` fixture scenarios (16.4, 16.9, 16.10).
- `citations.test.ts` in `packages/schema` for `validateCitations`'s five issue-producing cases (unknown evidence, quote not found, empty quote, no citations, multiple issues in claim-then-citation order) plus the empty-claims and non-mutation cases.
- A Boundary_Test (`boundary.test.ts`, matching the existing `packages/collector/src/boundary.test.ts` pattern) that scans `src/**/*.ts` excluding `*.test.ts`/`*.property.test.ts`, and a unit case feeding it a literal `node:fs`-importing string fixture to confirm it reports a violation (2.6).

**Property tests** (Vitest + fast-check, ≥100 runs each, imported from `@spectral/schema/testing`'s `validBundleArb`, extended locally with helpers (including `rolloutScenarioArb`, below) that force OOM/137/liveness/Killing/`kube-probe`-404/image-pull/rollout/node-condition content into generated items per Requirement 17.6):

| # | File | Property (design doc §) |
|---|------|--------------------------|
| 1 | `classify.property.test.ts` | Property 1 — never throws, no `could not be evaluated` note |
| 2 | `classify.property.test.ts` | Property 2 — citations always validate |
| 3 | `classify.property.test.ts` | Property 3 — determinism |
| 4 | `classify.property.test.ts` | Property 4 — evidence/missingEvidence order independence |
| 5 | `classify.property.test.ts` | Property 5 — noise-line invariance |
| 6 | `challenge.property.test.ts` | Property 6 — Evidence Challenge monotonicity |
| 7 | `rules/rollout.property.test.ts` | Property 7 — rollout monotonicity + citation hygiene |
| 8 | `rules/rollout.property.test.ts` | Property 8 — rollout arithmetic and inclusive window |
| 9 | `rules/rollout.property.test.ts` | Property 9 — rollout names the owning ReplicaSet |

`rolloutScenarioArb` (in `packages/schema/src/arbitraries.ts` for the schema-level parts, extended in `src/test-arbitraries.ts`) generates a whole ownership scenario, not just a rollout item:

- an owning ReplicaSet with a generated name `<app>-<hash>`, and a pod whose name is `<owning name>-<id>`;
- ownership information in one of two forms: `pod.ownerReferences` with a `ReplicaSet` entry naming the owner (any trigger), or, with trigger `pod_deleted`, empty `ownerReferences` so only the pod-name prefix identifies the owner;
- zero or more decoy ReplicaSets with distinct names that do not match the pod name, and with generated `revision`, `changeCause` and `creationTimestamp` (including earlier, later, and higher-revision than the owner, and with failures falling in their windows);
- Warning events and terminated `container_status` items at offsets from the owner's `creationTimestamp` that include `-1`, `0`, `600` and `601` seconds;
- an optional "unowned" variant in which no listed ReplicaSet owns the pod;
- a returned descriptor `{ owner, decoys, ownership }` so that properties can compare the claim against the known owner.

Each property test is tagged in a comment immediately above the `fc.assert`/`it` block:

```ts
// Feature: classifier, Property 6: Evidence Challenge never raises certainty
it("challenge never raises claim rank", () => {
  fc.assert(
    fc.property(validBundleArb(), fc.integer({ min: 0, max: 998 }), (bundle, n) => { ... }),
    { numRuns: 100 },
  );
});
```

and every property test asserts, at least once across its generated cases, that `classify(...).claims` is non-empty for some generated input (17.7) — done by combining the generic `validBundleArb()` with the forced-content extensions from 17.6 so that Rule-firing cases are reliably represented, then checking `fc.assert`'s reported cases include at least one non-empty `claims` (implemented as a side-channel assertion after the main property, using a `beforeAll`/sampling pass with `fc.sample`, or equivalently asserting the property only after confirming via a non-generated example-based smoke case that the forced-content generator fires the Rule — the design leaves the exact mechanic to the implementer, consistent with 17.7's wording that only requires "at least one generated case" to be non-empty, not every case).

The schema package additionally gets two new property tests for Requirement 3.11/3.12/17.9:

```ts
// in packages/schema/src/citations.property.test.ts
// Property: any non-empty substring of an item's content is accepted as a quote
// Property: withoutEvidence on a cited item flips validateCitations to unknown_evidence
// Property: appending one character to a valid quote yields quote_not_found
```

All property tests run at ≥100 iterations (17.1) and are, per the workflow's own instructions for this spec, required deliverables rather than optional.
