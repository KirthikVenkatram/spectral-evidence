# Requirements Document

## Introduction

A visitor can open a bundle written by `spectral collect` on their own cluster, entirely in the browser. The file is read, validated and classified on the visitor's machine. There is no server, no upload and no AI call. The answer column always shows the existing Rules only state.

This spec changes `apps/morgue` only. It does not change `packages/*` or `public/data/*`, and adds no runtime dependency.

## Glossary

- **Local_Bundle**: a bundle the visitor opened from a file. It lives in memory and is never persisted.
- **Local_Store**: the in-memory holder of Local_Bundles for the current page load.
- **Local_Route**: `#/local/<bundleId>`.
- **Rules_Only_State**: the existing answer state built from classifier Findings, with no model text (existing `fromFindings` path).
- **Status_Region**: one `aria-live="polite"` element on the home screen that carries every message in this spec.
- **Drop_Zone**: the dashed paper area on home that accepts a dropped file.

## Hard rules

- H1. No change in `packages/*` or `public/data/*`. No new runtime dependency.
- H2. The local flow makes no network request: no `fetch`, no `XMLHttpRequest`, no LLM call, no API key field.
- H3. A Local_Bundle is never persisted: no `localStorage`, `sessionStorage`, IndexedDB or cookie.
- H4. Existing components are reused, not forked. Existing behaviour tests stay unchanged. Changes to existing components are additive and optional, and default to today's behaviour.
- H5. Style follows the séance look in `tokens.css` and `docs/mockup-v2`: paper surfaces, plain modern controls, amber for the next click, 44px targets, `:focus-visible` ring, reduced motion respected.
- H6. `.env` files are never read. No secret-shaped literal appears in any file. Tests build such values at runtime with the fake-secrets helpers.

## Requirements

### Requirement 1: Home section "Open your own bundle"

1. THE Home screen SHALL show a section headed "Open your own bundle" between "The morgue" and "How it works".
2. THE section SHALL contain a Drop_Zone with the visible text "Drop a bundle here" and an accessible name, and a "Choose file" button that opens a file picker (`input type="file" accept=".json"`).
3. THE section SHALL show three numbered steps beside the Drop_Zone:
   1. run `spectral collect --context <ctx> --namespace <ns> --pod <pod>` on your cluster
   2. drop the JSON here
   3. burn evidence and watch the verdict move
4. THE command SHALL be set in JetBrains Mono with a "Copy" button that uses `navigator.clipboard.writeText`. WHEN the copy fails or the API is missing, THE section SHALL show "select and copy" and the command text SHALL be selectable.
5. THE section SHALL show below: "Read-only. Secrets redacted at capture. Your bundle never leaves this browser."
6. THE HomeHeader nav SHALL include a "Your bundle" control that scrolls to the section and focuses its heading, in the same way as "How it works" and "Cases" (no change to `location.hash`).

### Requirement 2: Reading the file

1. THE app SHALL read the file with `FileReader` only.
2. IF the file name does not end in `.json` (case-insensitive), THEN THE app SHALL reject it before reading and show the type message.
3. IF the file is larger than 5 MB (5 × 1024 × 1024 bytes), THEN THE app SHALL reject it before reading and show the size message.
4. IF several files are dropped, THEN THE app SHALL open none and say to drop one file at a time.
5. IF the reader errors, THEN THE app SHALL show the read-failure message.

### Requirement 3: Validation and messages

THE app SHALL validate in this order: JSON syntax, `parseBundle`, `verifyManifest`. On any failure THE app SHALL stay on home, keep the current Local_Store unchanged and write the message into the Status_Region.

| Case | Message |
|---|---|
| not `.json` | `That is not a .json file. Choose the JSON file written by spectral collect.` |
| over 5 MB | `That file is larger than 5 MB. A Spectral Evidence bundle is smaller than that.` |
| several files | `Drop one file at a time.` |
| reader error | `The file could not be read. Try again.` |
| not valid JSON | `That file is not valid JSON.` |
| schema failure | `That is not a Spectral Evidence bundle. First problem: <path>: <message>.` (`<path>` is the first `parseBundle` issue path, or "the top level" when empty; each part truncated to 120 characters) |
| manifest mismatch | `This bundle's manifest does not match its evidence. The evidence was edited after capture. First mismatch: <evidenceId> (<reason>).` |

Messages are plain text. Content from the file is never rendered as markup.

### Requirement 4: Opening a valid bundle

1. WHEN a file passes all checks, THE app SHALL put the bundle in the Local_Store and set the hash to `#/local/<bundleId>`.
2. THE Local_Route SHALL render the existing `IncidentPage` for that bundle, with the classifier running in the browser exactly as for built-in bundles.
3. WHEN the route changes to a Local_Route, focus SHALL move to the page `h1`, as for incident routes.
4. A Local_Bundle SHALL NOT appear in the morgue list, and SHALL NOT replace a built-in bundle with the same `bundleId`. The two routes (`#/incident/…`, `#/local/…`) are independent.

### Requirement 5: Rules only answers

1. FOR a Local_Bundle, no precomputed answer SHALL be requested or shown, whatever the burn state or question.
2. THE question chips SHALL come from `presetQuestions` for the bundle's `bundleId`. WHEN `presetQuestions` returns none, THE chips SHALL be the fixed list in `src/domain/genericQuestions.ts`: "Why did it die?", "Was it the rollout?", "Is the node healthy?". Every chip SHALL lead to the Rules_Only_State, and Summon works.
3. THE provenance footer SHALL read `rules only · your bundle never left this browser`, from the first render of a Local_Bundle (before any question or burn).
3a. In local mode `useIncidentState` SHALL never request a precomputed answer, even when the `bundleId` equals a built-in bundle's.
4. Burn, Restore all, What changed, the timeline, the Gone list and threads (from the classifier's cited evidence) SHALL work as for built-in bundles.

### Requirement 6: Local identity in the header

1. IncidentHeader SHALL show a "local bundle" ToeTag chip among the case-fact chips.
2. THE breadcrumb's middle item SHALL read "Your bundle" (not "Cases"), and its accessible name SHALL be "Your bundle, back to the morgue".
3. THE eyebrow SHALL read `YOUR BUNDLE · <NAMESPACE> · <CLUSTER>` instead of a case number, because a Local_Bundle has no place in the morgue's numbering. (Assumption, see design.)

### Requirement 7: Refresh and unknown ids

1. WHEN `#/local/<id>` is opened and the Local_Store has no bundle with that id, THE app SHALL replace the hash with `#/` and show `Local bundles aren't stored. Drop the file again.` in the Status_Region.
2. THE message SHALL clear when the visitor starts a new drop.

### Requirement 8: Drag and keyboard

1. WHILE a file is dragged over the Drop_Zone, THE border SHALL turn amber and the text SHALL read "Release to open".
2. THE whole Drop_Zone SHALL be operable by keyboard through the "Choose file" button: it is in the tab order, shows the `:focus-visible` ring, and activates with Enter and Space.
3. Dropping a file anywhere on the Drop_Zone SHALL NOT let the browser navigate to the file.

### Requirement 9: Accessibility and motion

1. THE Status_Region SHALL be `aria-live="polite"`, present in the DOM before any message is written, and carry every message in Requirements 3 and 7.
2. THE copy result ("Copied" or "select and copy") SHALL be announced through a polite live region.
3. All controls SHALL be at least 44px high and wide.
4. WITH `prefers-reduced-motion: reduce`, the Drop_Zone state change SHALL use no transition.

## Out of scope

- Storing, exporting or sharing a Local_Bundle.
- Any LLM or AI answer for a Local_Bundle.
- Running `spectral collect` or reading a cluster from the browser.
- Opening several bundles side by side.
