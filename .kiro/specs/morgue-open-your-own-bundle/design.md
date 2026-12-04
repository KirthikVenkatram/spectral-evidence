# Design Document

## Overview

A new in-memory store and a `local` route let the existing `IncidentPage` render a bundle that came from a file. A small optional context, `LocalModeContext`, switches the three places that differ for local bundles: answer loading, the provenance footer text, and the header. With no provider, every existing component behaves as before.

All code is in `apps/morgue/src`. Nothing in `packages/*` or `public/data/*` changes.

## What I found in the code

- `Route` is `home | incident`. `App` uses `route.kind` for the focus key, and `Routed` looks the bundle up in the built-in list.
- `useIncidentState` asks `neededFile(...)` for a precomputed file and calls `loader.loadAnswer`. A Local_Bundle whose id equals a built-in one (the grimstone fixture, the required test) would therefore fetch a precomputed answer. The id match must be cut off, not just hoped away.
- `presetQuestions(index, bundleId)` only returns questions for built-in ids. A bundle from a visitor's cluster has a new id, so it gets no chips and the existing `NO_PRESET_TEXT`. See decision D2.
- `ProvenanceFooter classifier` renders `no AI answer for this burn state`. `Parchment` renders it, so the footer must pick its text itself (context) and `Parchment` stays untouched.
- `IncidentHeader` hard-codes "Cases" and the case number from the built-in list.
- `HomeHeader` nav items are buttons that scroll and focus, and leave `location.hash` alone (existing requirement 11.4). "Your bundle" follows that pattern.
- The built-in data load in `App` uses `fetch` on page load. That is the morgue's own data, before any drop. The local flow itself adds no request.

## Architecture

```mermaid
flowchart LR
  Drop[LocalBundleSection] -->|File| Read[readLocalFile]
  Read -->|FileReader text| Validate[validateLocalText]
  Validate -->|ok bundle| Store[LocalStoreProvider]
  Validate -->|message| Status[Status region]
  Store --> Hash[#/local/id]
  Hash --> Routed
  Routed -->|found| LocalView[IncidentPage in LocalModeContext]
  Routed -->|missing| Redirect[replace #/ + notice]
```

### Files

New:

| File | Purpose |
|---|---|
| `data/LocalStore.tsx` | `LocalStoreProvider`, `useLocalStore()`: `get(id)`, `open(bundle)`, `notice`, `setNotice`. State in `useState`. No storage API. |
| `data/localBundle.ts` | Pure: `LIMIT_BYTES`, `checkFile(file)`, `validateText(text)` returning `{ ok: true, bundle } or { ok: false, message }`. Uses `parseBundle` and `verifyManifest` from `@spectral/schema`. |
| `data/readFile.ts` | `readLocalFile(file)`: `checkFile`, then `FileReader.readAsText`, then `validateText`. Returns the same result type. |
| `data/LocalModeContext.tsx` | `LocalModeContext` (default `false`), `useLocalMode()`. |
| `components/LocalBundleSection.tsx` + `.css` | The home section: Drop_Zone, hidden input, Choose file button, steps, command, Copy, privacy line, Status_Region. |
| `components/LocalIncident.tsx` | Wraps `IncidentPage` in `LocalModeContext` and a `DataContext` with `bundles: []`, the built-in `answerIndex` (for chips) and a loader whose `loadAnswer` returns `{ ok: false }` and is never called. |

Changed (additive, optional, default unchanged):

| File | Change |
|---|---|
| `domain/route.ts` | `Route` gains `{ kind: "local"; bundleId }`. `parseRoute`/`formatRoute` handle `#/local/<id>` with the same rules as incident ids. |
| `App.tsx` | Wrap in `LocalStoreProvider`. `routeKey` handles `local`. `Routed` renders `LocalIncident`, or redirects. |
| `hooks/useIncidentState.ts` | `useLocalMode()`: when true, `neededFile` returns `null` and `selectDisplayedAnswer` gets an empty index. Questions still come from `presetQuestions`. |
| `components/ProvenanceFooter.tsx` | Classifier branch reads `useLocalMode()` and prints `rules only · your bundle never left this browser`. |
| `components/IncidentHeader.tsx` | Local mode: "local bundle" ToeTag, "Your bundle" crumb, eyebrow `YOUR BUNDLE · NS · CLUSTER`. |
| `components/HomeHeader.tsx` | Optional `onScrollToLocal`; renders the "Your bundle" button when given. |
| `components/HomeScreen.tsx` | Renders `LocalBundleSection` between `cases` and `how`; passes `onScrollToLocal`. |

## Components and behaviour

### validateText

```ts
type LocalResult = { ok: true; bundle: EvidenceBundle } | { ok: false; message: string };
```

1. `JSON.parse` in try/catch gives the "not valid JSON" message.
2. `parseBundle(json)`. On failure, take `issues[0]`; path `""` becomes "the top level"; truncate path and message to 120 characters.
3. `verifyManifest(bundle)`. On failure, take `mismatches[0]` for `evidenceId` and `reason`.
4. Return the parsed bundle. The classifier runs later, in `IncidentPage`, as for built-ins.

### LocalBundleSection

- Layout: a two-column grid on wide screens, single column on narrow. Left: Drop_Zone. Right: numbered steps, command and Copy.
- Drop_Zone: `div role="group" aria-labelledby` pointing at the "Drop a bundle here" text. Dashed 1.5px border in the paper/border token. `data-over="true"` sets the border to `--amber` and swaps the text to "Release to open". Drag state uses `dragenter`/`dragleave` with an enter counter, and only reacts when `dataTransfer.types` includes `Files`. `dragover` and `drop` call `preventDefault`.
- Choose file: `<button class="btn btn--primary">`, min 44px, calls `inputRef.current.click()`. The input is visually hidden with `tabIndex={-1}` and `aria-hidden`; the button is the one focus stop. Amber is the one "next click" here: the Choose file button.
- Input `value` is reset after each read so the same file can be chosen again.
- Status_Region: `<p role="status" aria-live="polite">`, always mounted. The message source is the local error state or `LocalStore.notice`. Starting a drop clears both.
- Copy: `navigator.clipboard?.writeText(cmd)` in try/catch. On success, a polite live "Copied". On failure, "select and copy" and `user-select: all` on the `<code>`.
- Command text: `spectral collect --context <ctx> --namespace <ns> --pod <pod>`, class using the JetBrains Mono token already in `tokens.css` (check name during implementation).
- Reduced motion: transitions on the Drop_Zone are only declared inside `@media (prefers-reduced-motion: no-preference)`.

### Routing

- `Routed`, local route: `store.get(id)`; if found render `<LocalIncident bundle>`. If not, render `HomeScreen` straight away, call `setNotice("Local bundles aren't stored. Drop the file again.")` and `location.replace("#/")` in an effect. Rendering home directly avoids a flash of "No such incident".
- After a valid drop: `store.open(bundle)`, then `location.hash = formatRoute({ kind: "local", bundleId })`.
- `App` focus effect keys on `local:<id>`.

### Local mode data path

`LocalIncident` provides:

```ts
{ bundles: [], rejected: [], answerIndex: builtIn.answerIndex, loader: noLoader }
```

`useIncidentState` in local mode never computes a file, so `loader.loadAnswer` is not reached. `noLoader.loadAnswer` still resolves `{ ok: false }` as a second guard. `bundles: []` makes `caseNumber` fall back to 1, which the header ignores in local mode.

## Decisions to confirm

- **D1. Context switch over props.** A context avoids threading a prop through `IncidentPage`, `Parchment` and `ProvenanceFooter`. Cost: one hidden input to three existing files. Alternative: optional props on each, more diff, same behaviour.
- **D2 (decided). Generic questions.** The `presetQuestions` result is used when non-empty. Otherwise the fixed list in `domain/genericQuestions.ts` is used. `IncidentPage` also renders the footer in local mode when no answer is displayed yet, so it shows from the first render.
- **D3 (approved). Eyebrow.** The spec lists the chip and breadcrumb only. A "CASE 001" eyebrow on a local bundle would be wrong, so I replace it with `YOUR BUNDLE · NS · CLUSTER`. Say if you want it left alone.
- **D4 (approved). Nav control is a button.** You wrote "anchor"; existing nav items are buttons that scroll and leave the hash alone, and a hash anchor would trigger the router. I follow the existing pattern.
- **D5. Store keeps a map, not one slot.** Back navigation between two opened bundles keeps working. It still clears on reload.
- **D6 (approved). Network wording.** On a reload, the app fetches the built-in morgue data like any visit. No request is made by, or for, the local flow, and tests assert that from the first drop.

## Testing strategy

Vitest, Testing Library, fast-check. Tests live beside the source. Existing tests are not edited.

- `data/localBundle.test.ts`: each failure message, order of checks, truncation, size boundary (exactly 5 MB passes, +1 byte fails), extension case.
- `data/localBundle.property.test.ts`: any string never throws and returns a message or a valid bundle.
- `components/LocalBundleSection.test.tsx`: drag state text and amber `data-over`, Choose file reachable by Tab and Enter/Space, status `aria-live`, Drop_Zone accessible name, Copy success and failure.
- `App.local.test.tsx`: full flow with the grimstone fixture (verdict OOM, burn E001 gives ROLLOUT, footer text), each error keeps `#/`, refresh redirect with message.
- Spies, installed before the first drop and checked at the end of the flow: `globalThis.fetch`, `XMLHttpRequest.prototype.open`, `Storage.prototype.setItem` (local and session), and the `document.cookie` setter. All must have zero calls. The injected test loader is wrapped so a call to `loadAnswer` also fails the test.
- `App.local.property.test.tsx`: `numRuns >= 100`. For bundles from `@spectral/schema/testing` that pass `parseBundle` and `verifyManifest` (others are skipped with `fc.pre`), the local route shows the classifier's verdict label and never shows a precomputed answer: no "pre-computed" or "model" provenance, no answer region with model claims.

Fixtures: the fixture file is read at test time from `fixtures/captured`. Tampered and invalid inputs are built at runtime from it. No secret-shaped literal is written.

## Risks

- Existing `HomeScreen` and `HomeHeader` tests may count nav items or sections. If one does, I stop and report instead of editing it.
- Rendering `IncidentPage` 100 times in the property test is slow. I will use a small evidence range in the arbitrary and cleanup between runs, and report the runtime.
- `location.replace("#/")` in jsdom: verified during implementation; the fallback is `history.replaceState` plus a `hashchange` dispatch.
