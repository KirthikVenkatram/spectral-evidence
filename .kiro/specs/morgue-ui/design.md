# Design Document

## Overview

The Morgue (`apps/morgue`) is a static React + Vite + TypeScript single-page app. It has no server component: at build time a prepare-data script validates and copies incident data into `public/`, and in the browser the app fetches those static files, runs the deterministic classifier locally, and renders an Ouija board and an evidence board. No network call other than `fetch` of same-origin static files is made, and no `@spectral/investigator` Node code (CLI, provider client, prompt builder) ever reaches the browser bundle.

Two engines drive what the user sees on an Incident Page:

1. **Precomputed answers** — validated `PrecomputedAnswer` records produced ahead of time by the investigator CLI, shown as-is when they match the current question and burned set exactly.
2. **Live classification** — `@spectral/classifier`'s `classify(bundle)`, run in the browser on the `Working_Bundle` (the loaded bundle with zero or more evidence items removed via `withoutEvidence`). This is the fallback whenever no precomputed variant matches, and it is always what drives the home screen's Live_Verdict and the Evidence Challenge's "rules only" mode.

The central design constraint, repeated from the requirements, is that the Evidence Challenge must never look rigged: burning evidence can only hold or weaken a claim's level in the rules-only path, never strengthen it, because the classifier only derives claims from evidence that is actually present.

## Schema move (browser-safe imports)

**What moves.** `Provenance`, `InvestigationResult`, `PrecomputedAnswer`, `AnswerIndexEntry`, `AnswerIndex` move from `packages/investigator/src/provenance.ts` to a new file `packages/schema/src/provenance.ts`. These are pure Zod schemas with a single dependency on `Answer` and `EvidenceId`, both already in `@spectral/schema`. Nothing in `provenance.ts` touches Node built-ins, so the move is mechanical.

**What stays.** Everything else in `packages/investigator` stays put: the CLI (`cli/*`), the provider client, the prompt builder, the redactor, the level cap, the parser, the validator, and `investigate.ts`. None of these are imported by the Morgue.

**How the investigator keeps working.**
- `packages/investigator/src/provenance.ts` is deleted. Every internal import of `./provenance.js` (in `investigate.ts`, `provenance.test.ts`, `investigate.e2e.test.ts`, `cli/precomputeCommand.ts`) changes to `@spectral/schema`.
- `provenance.test.ts` moves to `packages/schema/src/provenance.test.ts` (tests live next to the source they cover, per the structure steering doc) and imports from `./provenance.js` locally. The investigator's own `investigate.e2e.test.ts` and `cli/precomputeCommand.test.ts` keep testing investigator behavior; they now import the schemas from `@spectral/schema`.
- `packages/investigator/src/index.ts` keeps re-exporting the five names, now sourced from `@spectral/schema`, so any existing external consumer of `@spectral/investigator` (the precompute CLI's own callers, and the `index.test.ts` barrel test) keeps working unchanged:
  ```ts
  export { Provenance, InvestigationResult, PrecomputedAnswer, AnswerIndexEntry, AnswerIndex } from "@spectral/schema";
  ```
- `packages/investigator/package.json` already depends on `@spectral/schema` (`workspace:*`), so no dependency change is needed there.
- `packages/schema/src/index.ts` gains one line: `export { Provenance, InvestigationResult, PrecomputedAnswer, AnswerIndexEntry, AnswerIndex } from "./provenance.js";`.
- `packages/schema/package.json` needs no new dependency (it already depends on `zod`).

**Why this satisfies the constraint in product/structure steering.** "Import shared types from `packages/schema`. Do not redefine them" now applies cleanly to the Morgue: the app's `package.json` depends on `@spectral/schema` and `@spectral/classifier` only, never on `@spectral/investigator`. This also removes any chance that a bundler accidentally pulls Node-only code (`fs`, `process.env`, the provider client) into the browser build, which protects the security rule that no `LLM_API_KEY` reaches the client.

**Verification that the move is safe.** `provenance.ts` imports only `zod` and `{ Answer, EvidenceId } from "@spectral/schema"`; it is moving within the same dependency direction (investigator already depends on schema), so there is no new circular dependency. Confirmed by reading `packages/investigator/src/provenance.ts` and `packages/schema/src/index.ts` in the repository.

## Architecture

```mermaid
graph TD
    subgraph "Build time (Node, prepare-data script)"
        FX["fixtures/captured/*.json"] --> PD["prepare-data.ts"]
        IDX["apps/morgue/public/data/index.json\n(answer index, hand-authored/precomputed)"] --> PD
        ANS["apps/morgue/public/data/*.json\n(PrecomputedAnswer files)"] --> PD
        PD -->|parseBundle, verifyManifest,\nAnswerIndex, PrecomputedAnswer,\nvalidateCitations| OUT["apps/morgue/public/data/bundles/*.json\n+ bundles/index.json"]
    end

    subgraph "Browser (apps/morgue)"
        DL["Data Loader"] -->|fetch| OUT
        DL -->|fetch| IDX
        DL -->|fetch| ANS
        DL --> STORE["App state:\nbundles, answerIndex,\nroute, burnedSet, selectedClaim"]
        STORE --> HOME["Home screen (Drawers)"]
        STORE --> INC["Incident Page"]
        INC --> BOARD["Ouija Board (SVG + Motion)"]
        INC --> PARCH["Parchment"]
        INC --> EB["Evidence Board"]
        STORE -->|classify| CLS["@spectral/classifier"]
        STORE -->|withoutEvidence| CHAL["@spectral/schema challenge"]
    end
```

- **Packages used by the Morgue:** `@spectral/schema` (bundle/answer/provenance schemas, `parseBundle`, `verifyManifest`, `validateCitations`, `withoutEvidence`, `REMOVED_REASON`), `@spectral/classifier` (`classify`, `Findings`). No other workspace package.
- **No state management library.** App state is small and local: loaded bundles, the answer index, the current route, the burned set and displayed-answer cache for the open incident, and the selected claim. React `useReducer`/`useState` plus context for the data loader's cache is sufficient; this avoids an unrequested dependency.
- **Routing.** A minimal hand-rolled hash router (`useHashRoute` hook) rather than a routing library, since there are exactly two route shapes (`#/` and `#/incident/:bundleId`) and Requirement 4 is fully specified. `parseRoute`/`formatRoute` are pure functions, tested directly (see Correctness Properties).

## Components and Interfaces

### Prepare-data script — `apps/morgue/scripts/prepare-data.ts`

Run via a `pnpm` script (`"prepare-data": "tsx scripts/prepare-data.ts"`) invoked by `"build": "pnpm prepare-data && vite build"`.

```ts
interface PrepareDataOptions {
  fixturesDir: string;   // fixtures/captured
  publicDataDir: string; // apps/morgue/public/data
}

interface DataIssue {
  file: string;
  message: string;
}

// Pure core, unit/property tested without touching the filesystem.
function checkDataSet(
  bundles: Map<string, unknown>,          // file name -> parsed JSON
  answerIndex: unknown,
  answerFiles: Map<string, unknown>,      // file name -> parsed JSON
): DataIssue[];

// Thin I/O shell: reads fixturesDir/publicDataDir, calls checkDataSet,
// writes public/data/bundles/*.json and bundles/index.json, prints issues,
// sets process.exitCode.
async function run(options: PrepareDataOptions): Promise<void>;
```

`checkDataSet` is where Requirement 1's validation rules live, so they are testable without a temp directory:
- Each bundle parses with `parseBundle` and passes `verifyManifest`.
- `answerIndex` parses with `AnswerIndex`.
- Each file named in the index parses with `PrecomputedAnswer`, and its `bundleId`, `question`, `removedEvidenceId` match the index entry's fields exactly.
- For each index entry, `withoutEvidence(bundle, removedEvidenceId)` (skipped when `removedEvidenceId` is `null`) is applied to the bundle named by `bundleId`, and `validateCitations` runs against the result.
- Every `DataIssue.message` is built only from field names, IDs and a fixed catalogue of issue templates — never from `EvidenceItem.content` — satisfying 1.10.

### Data Loader — `apps/morgue/src/data/loader.ts`

```ts
interface FetchLike {
  (url: string): Promise<Response>;
}

interface LoadResult<T> {
  ok: true; value: T;
} | {
  ok: false; file: string; issues: string[];
}

interface DataLoader {
  loadBundles(): Promise<{ bundles: EvidenceBundle[]; rejected: { file: string; issues: string[] }[] }>;
  loadAnswerIndex(): Promise<LoadResult<AnswerIndex>>;
  loadAnswer(file: string): Promise<LoadResult<PrecomputedAnswer>>; // cached per session
}

function createDataLoader(fetchImpl: FetchLike, basePath: string): DataLoader;
```

- `resolveDataUrl(basePath, path)` is a pure helper (`${basePath.replace(/\/$/, "")}/${path}`), unit- and property-tested for Requirement 2.1/11.7.
- `loadBundles` fetches `bundles/index.json`, then each listed bundle file, parses with `parseBundle`, checks `verifyManifest`; a bundle that fails either check goes to `rejected` with its file name and issues instead of throwing, satisfying 2.4/2.5.
- `loadAnswer` memoizes by file name in a `Map` held in the loader instance (session-lifetime, not persisted), satisfying 2.8.
- All fetch failures (network reject, non-2xx) are caught and turned into the same `LoadResult` failure shape carrying the file name, so the UI layer has one error shape to render with a retry button (2.6).

### Classifier adapter — `apps/morgue/src/domain/liveVerdict.ts`

```ts
function classifySafely(bundle: EvidenceBundle): Findings | { verdict: "UNKNOWN"; claims: []; cannotEstablish: ["could not be classified"] };
```

Wraps `classify` in a try/catch so one bad bundle never breaks the home screen list (3.8).

### Evidence Challenge state — `apps/morgue/src/domain/challenge.ts`

This is the core domain logic behind Requirement 9, kept as pure functions so it is directly property-testable without React.

```ts
interface ChallengeState {
  bundle: EvidenceBundle;     // original, loaded bundle — never mutated
  burnedIds: string[];        // ordered Burned_Set, as burned
  workingBundle: EvidenceBundle;
  lastIssue: string | null;   // first issue message from a failed withoutEvidence
}

function initChallenge(bundle: EvidenceBundle): ChallengeState;

// Pure reducer. On failure (unknown id), returns a state equal to `state`
// except `lastIssue` is set — Burned_Set and workingBundle are unchanged (9.13).
function burn(state: ChallengeState, evidenceId: string): ChallengeState;

function restoreAll(state: ChallengeState): ChallengeState;

type DisplayedAnswer =
  | { kind: "precomputed"; answer: PrecomputedAnswer }
  | { kind: "rulesOnly"; findings: Findings };

// Implements the exact-single-burn rule (Assumption, Requirement 9.4/9.5).
function selectDisplayedAnswer(
  state: ChallengeState,
  question: string,
  bundleId: string,
  index: AnswerIndex,
  answerByFile: (file: string) => PrecomputedAnswer | undefined, // from the loader's cache
): DisplayedAnswer;
```

`selectDisplayedAnswer`: when `state.burnedIds.length === 1`, look for an index entry with matching `bundleId`, `question`, and `removedEvidenceId === state.burnedIds[0]`; if found and its answer is loaded, return `precomputed`. In every other case (zero burns use the `removedEvidenceId === null` entry the same way; two or more burns, or no match) return `rulesOnly` with `classify(state.workingBundle)`. This single function is the one place the "exact single burn" rule is implemented, so Requirement 9.4/9.5 and the Assumption are satisfied by construction rather than scattered checks.

### Change summary — `apps/morgue/src/domain/changeSummary.ts`

```ts
interface ChangeLine { kind: "claim" | "verdict" | "cannotEstablish"; text: string; }

function diffAnswers(
  before: { verdict: string; claims: Claim[]; cannotEstablish: string[] },
  after: { verdict: string; claims: Claim[]; cannotEstablish: string[] },
): ChangeLine[];
```

Pure function: for each claim in `before`, look up the same `id` in `after`; emit `"<id>: <oldLevel> -> <newLevel>"` or `"<id>: <oldLevel> -> removed"`. Emit `"verdict: <old> -> <new>"` only when different. Emit one line per `cannotEstablish` entry present in `after` but not `before`. Empty result renders as the fixed "No change" text (9.9) at the UI layer, not inside `diffAnswers`, so the function's contract stays "list of differences" with no special-casing.

### Quote marking — `apps/morgue/src/domain/quoteMark.ts`

```ts
type ContentSegment = { text: string; marked: boolean };

// Exact, case-sensitive, first-occurrence-only split (Requirement 7.3/7.10).
function splitByQuote(content: string, quote: string): ContentSegment[];
```

Concatenation of returned segment texts always equals `content` (round-trip-shaped invariant), and at most one segment has `marked: true`, covering exactly `content.indexOf(quote)` through `+ quote.length` when `quote` occurs, with no segments marked when it does not. The `EvidenceCard` component renders each segment as a text node or a `<mark>`, never via `dangerouslySetInnerHTML`, which also satisfies 6.5's "render as text, not HTML" rule for the same component.

### Ouija board timing — `apps/morgue/src/domain/spelling.ts`

```ts
interface LetterStep { letter: string; delayMs: number; }

function spellPath(verdictWord: string): LetterStep[]; // one step per character, evenly paced, total <= 2000ms
function verdictWord(answer: { verdict: string; silent: boolean }): string; // silent -> "SILENT"
```

`spellPath` is pure and deterministic so its total duration can be checked directly without rendering (8.4); the `OuijaBoard` component consumes it with Motion's `animate` sequencing, or — under `prefers-reduced-motion` — skips straight to the final state (8.5).

### React component tree

```
App
├── useHashRoute()                      (#/  |  #/incident/:bundleId)
├── HomeScreen
│   └── Drawer[]                        (pod, namespace, trigger, Live_Verdict, collectedAt)
└── IncidentPage
    ├── IncidentHeader                  (pod, namespace, trigger, cluster, collectedAt, back link)
    ├── QuestionPicker + "Ask the spirits" button
    ├── OuijaBoard (svg, Motion, aria-live)
    ├── Parchment
    │   ├── ClaimList (ClaimRow[] with Level_Badge, Citation_Chip[])
    │   ├── CannotSeeList
    │   ├── ProvenanceFooter
    │   └── ChangeSummary                (after a burn)
    └── EvidenceBoard
        └── EvidenceCard[] | EmptyGrave[]
```

State for one open Incident Page (`useIncidentState` hook) composes `ChallengeState`, the selected `question`, `selectedClaimId`, and a cache of fetched `PrecomputedAnswer`s keyed by file name — wiring the pure domain functions above to the Data Loader and to React.

## Data Models

No new persisted data model is introduced; the Morgue consumes the existing `@spectral/schema` and `@spectral/classifier` types as-is:

- `EvidenceBundle`, `EvidenceItem`, `MissingEvidence`, `Claim`, `Citation`, `ClaimLevel`, `Answer` — from `@spectral/schema`.
- `Findings`, `Verdict` — from `@spectral/classifier`.
- `Provenance`, `InvestigationResult`, `PrecomputedAnswer`, `AnswerIndexEntry`, `AnswerIndex` — from `@spectral/schema`, after the move described above.

New types are UI/domain-local and live in `apps/morgue/src`:

| Type | Purpose |
|---|---|
| `Route` (`{ kind: "home" } \| { kind: "incident"; bundleId: string }`) | Parsed hash route |
| `ChallengeState` | Evidence Challenge state (above) |
| `DisplayedAnswer` | Discriminated union: precomputed vs. rules-only |
| `ChangeLine` | One line of a Change_Summary |
| `ContentSegment` | One marked/unmarked run of Evidence_Card content |
| `LetterStep` | One Planchette move |
| `LoadResult<T>` | Discriminated success/failure wrapper from the Data Loader |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Burning never raises a claim's level

For all bundles from the fixtures and for all sequences of burns applied to that bundle, if a claim ID is present in the rules-only answer both before and after the burn sequence, its level after is never higher (closer to `confirmed`) than its level before, under the order `confirmed < probable < hypothesis`.

**Validates: Requirements 9.18, 12.12**

### Property 2: Working bundle is the original minus exactly the burned items

For all bundles and for all sequences of burns of distinct existing evidence IDs, the working bundle's evidence set equals the original bundle's evidence set with the burned IDs removed, with no other item's ID changed.

**Validates: Requirements 9.19**

### Property 3: `withoutEvidence` failure leaves the challenge state unchanged except for the issue message

For all bundles and for any evidence ID not present in the working bundle, burning that ID leaves `burnedIds` and `workingBundle` unchanged and sets `lastIssue` to the first issue message.

**Validates: Requirements 9.13**

### Property 4: Restoring returns the challenge state to its initial value

For all bundles and for all sequences of burns, applying `restoreAll` afterward yields a state with an empty burned set and a working bundle equal to the original bundle.

**Validates: Requirements 9.10, 9.11, 9.12**

### Property 5: Exact-single-burn selects the matching precomputed variant, and nothing else does

For all answer indexes, bundle IDs and questions, `selectDisplayedAnswer` returns the precomputed kind if and only if the burned set has exactly one ID and the index contains an entry with that `bundleId`, that `question`, and `removedEvidenceId` equal to that one ID (with the zero-burn case using `removedEvidenceId === null`); in every other case it returns the rules-only kind.

**Validates: Requirements 9.4, 9.5**

### Property 6: Change summary lines match the before/after answers exactly, and are empty for identical answers

For all pairs of answers, `diffAnswers` produces exactly one claim line per claim ID present in the "before" answer, formatted `"<id>: <old> -> <new>"` or `"<id>: <old> -> removed"`; a verdict line if and only if the verdicts differ; one `cannotEstablish` line per entry newly present in "after"; and an empty list when the two answers have identical verdicts, claims and `cannotEstablish`.

**Validates: Requirements 9.6, 9.7, 9.8, 9.9**

### Property 7: Quote marking is an exact, case-sensitive, first-occurrence split that reconstructs the content

For all content strings and quote strings, concatenating the text of the segments returned by `splitByQuote` reproduces the original content exactly; at most one segment is marked; when the quote occurs verbatim in the content, the marked segment's text equals the quote and starts at its first occurrence; when it does not occur verbatim (including under any case or whitespace change), no segment is marked.

**Validates: Requirements 7.3, 7.10**

### Property 8: Evidence content is never interpreted as markup

For all evidence content strings, including those containing `<`, `>` and `&`, rendering an `EvidenceCard` produces a DOM subtree whose visible text equals the content exactly and which contains no element nodes created from the content.

**Validates: Requirements 6.5, 6.8**

### Property 9: Citation highlighting matches exactly the cards cited by the selected claim

For all claims and all working bundles, the set of `Evidence_Card`s rendered as highlighted when that claim is selected equals exactly the set of evidence IDs that appear in the claim's citations and are present in the working bundle; a cited ID absent from the working bundle renders its `Citation_Chip` as "burned" with no link.

**Validates: Requirements 7.2, 7.8**

### Property 10: Claim selection is an involution

For all claims, selecting a claim and then activating the same (now-selected) claim again returns the selection state to "none selected", with all highlights and quote marks removed.

**Validates: Requirements 7.1, 7.6**

### Property 11: Preset questions are exactly the distinct, bundle-matching, non-removed questions from the index

For all answer indexes and bundle IDs, the list of preset questions for that bundle equals the distinct `question` values of index entries whose `bundleId` matches and whose `removedEvidenceId` is `null`, in first-seen order, with no duplicates and no questions belonging to a different bundle.

**Validates: Requirements 5.2**

### Property 12: Hash route round-trips through a bundle ID

For all non-empty bundle ID strings without a `#` character, parsing the formatted incident route for that ID returns that same ID, and formatting `"home"` and parsing it back returns the home route.

**Validates: Requirements 4.1**

### Property 13: Drawer sort order is a valid total order by collection time, tie-broken by pod name

For all lists of bundles, the drawers rendered on the home screen are sorted so that for every adjacent pair, the earlier drawer's `collectedAt` is not before the later one's, and when two `collectedAt` values are equal the earlier drawer's pod name is not lexicographically after the later one's.

**Validates: Requirements 3.9**

### Property 14: Loaded bundles round-trip through JSON

For all valid bundles generated by the schema package's arbitraries, serializing to JSON and loading the result through the Data Loader's bundle validation yields a bundle deeply equal to the original.

**Validates: Requirements 2.9**

### Property 15: Data-loader URLs always resolve under the configured base path

For all base paths (with or without a trailing slash) and all relative data file paths, the URL the Data Loader fetches starts with the base path followed by the file path with no double slash and no path escaping the base.

**Validates: Requirements 2.1, 11.7**

### Property 16: Prepare-data validation reports every corrupted field and never echoes evidence content

For all generated data sets (bundles, an answer index, and answer files) seeded as valid and then mutated in exactly one field (a bad manifest hash, a mismatched `bundleId`, a dangling `file` reference, a citation quote not present in the evidence, or sentinel evidence content), `checkDataSet` returns at least one issue naming the affected file, and no issue message contains the sentinel evidence content.

**Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.10**

### Property 17: Planchette spelling completes within the time budget and visits the verdict's letters in order

For all verdict words (the seven board words and arbitrary short uppercase strings up to the maximum verdict length), `spellPath` returns one step per character of the word in order, and the sum of all step delays is at most 2000ms.

**Validates: Requirements 8.3, 8.4**

## Error Handling

| Failure | Where caught | User-visible result |
|---|---|---|
| Fetch of a bundle, the index, or an answer rejects or returns non-2xx | Data Loader | File name and failure shown with a "Try again" button that re-runs the same fetch (2.6) |
| Bundle fails `parseBundle`/`verifyManifest` | Data Loader | Bundle omitted from the drawer list; a dismissible notice names the rejected file (2.5); other bundles still render |
| Answer index or a `PrecomputedAnswer` fails schema validation | Data Loader | Treated as "fails to load"; Incident Page falls back to the rules-only answer with a notice naming the file (5.13) |
| No preset question exists for a bundle | Incident Page | Rules-only answer with the fixed text "No pre-computed question for this incident" (5.11) |
| `classify` throws for a bundle | `classifySafely` | That Drawer shows `UNKNOWN` / "could not be classified"; other Drawers unaffected (3.8) |
| `withoutEvidence` returns `success: false` (unknown evidence ID — should not happen from the UI, since Burn buttons only exist for present IDs, but handled defensively) | `burn` reducer | Burned set and working bundle unchanged; the first issue message is shown (9.13) |
| Route's `bundleId` matches no valid bundle | Router / Incident Page | "No such incident" with a link back to `#/` (4.3) |
| Prepare-data script finds any invalid bundle, index entry, answer file, or citation mismatch | Prepare-data script (build time) | Printed file path and issues; non-zero exit; build fails before `vite build` runs (1.6, 1.7, 1.8) |

Across all of these, failures are data problems (missing/invalid files) handled by falling back to a clearly labeled lesser answer or a retry, never by silently showing stale or fabricated content — consistent with the evidence-rules steering ("state when evidence is missing").

## Testing Strategy

**Unit and component tests** (Vitest + React Testing Library), covering specific examples, UI wiring and edge cases:
- Data Loader: a valid bundle, a bundle with a failed manifest, a bundle that fails `parseBundle`, an invalid index, an invalid answer, and a failed fetch (12.11).
- Prepare-data script: one fully valid temp data set (exit 0, writes `bundles/index.json`) and one invalid set per failure mode in Requirement 1 (exit non-zero, correct message).
- Home screen: tagline, how-it-works strip, instruction text, Drawer activation via click/Enter/Space, classify-throws fallback.
- Routing: refresh on an incident URL, unknown bundle ID, focus-to-heading on navigation, back link.
- Incident page: header fields, "Ask the spirits" loading the full answer, silent-answer rendering, no-preset-question fallback, failed-answer fallback.
- Evidence board: expand/collapse, Empty_Grave for `missingEvidence`, burned-reason text mapping.
- Claim/citation interaction: chip focus-move, collapsed-quote auto-expand, accessible "cited by claim `<id>`" attributes, non-colour quote-mark styling.
- Ouija board: SVG contents (letters/digits/YES/NO/GOODBYE), `aria-live` announced once per ask, reduced-motion skips animation and still spells the word, restarting an in-flight spelling.
- Evidence Challenge UI integration: Burn removes the card, shows an Empty_Grave, updates the verdict and shows the Change_Summary (component-level, composing the pure domain functions that are separately property-tested); Restore all re-enables/disables correctly; selection survives or clears per 10.4; "burn would change" hint appears only after a first burn.
- `9.17`/memory-only state: spy on `localStorage`/`sessionStorage` across a burn sequence and assert no writes.
- Accessibility smoke checks: keyboard reachability of every interactive element, visible focus indicator, text equivalents for level/verdict/state (12.2–12.5).

**Property-based tests** (fast-check, ≥100 iterations each, using `@spectral/schema`'s existing arbitraries plus local generators for routes/burn sequences), one test per property above, tagged with the property number and text, e.g.:

```ts
// Feature: morgue-ui, Property 1: Burning never raises a claim's level
```

Each property test targets the pure domain function it specifies (`burn`, `restoreAll`, `selectDisplayedAnswer`, `diffAnswers`, `splitByQuote`, `spellPath`, `drawerSort`/comparator, `parseRoute`/`formatRoute`, `resolveDataUrl`, `checkDataSet`, the Data Loader's bundle validation path) rather than the full rendered UI, so the tests are fast and do not depend on React. Property 8 and Property 9 are the two that must render (via React Testing Library) because they assert about the DOM; they still run 100+ generated inputs by rendering inside the property's `fc.assert`.

**Fixtures.** All tests use only `fixtures/` and `apps/morgue/public/data/` (12.16); no real cluster data, per the security steering doc.

**Investigator regression after the schema move.** `packages/investigator`'s existing test suite (`provenance.test.ts` relocated to `packages/schema`, plus `index.test.ts`, `investigate.e2e.test.ts`, `cli/precomputeCommand.test.ts`, etc.) is run unchanged (`pnpm --filter @spectral/investigator test`) to confirm the re-export preserves its public API; `packages/schema`'s suite (`pnpm --filter @spectral/schema test`) runs the relocated `provenance.test.ts` as part of its normal run.
