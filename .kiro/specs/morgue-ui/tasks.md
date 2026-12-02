# Implementation Plan: Morgue UI

## Overview

TypeScript throughout (strict mode), pnpm workspaces, Vitest and fast-check, React + Vite for `apps/morgue`. The plan follows the phases in the requirements.

- **Phase 1 (MVP):** schema move, prepare-data, loader, morgue list, routing, incident page, evidence board, claim selection and quote marking, tests.
- **Phase 2:** Ouija board and animation, Burn and Restore all, change summary.
- **Phase 3:** GitHub Pages workflow.

The Morgue imports only `@spectral/schema` and `@spectral/classifier`, never `@spectral/investigator`. Tests sit next to the source they cover. Use only synthetic fixtures in `fixtures/` and the files in `apps/morgue/public/data/`. Never open `.env` or `.env.*`.

## Tasks

### Phase 1: MVP

- [x] 1. Move answer and provenance schemas to `packages/schema`
  - [x] 1.1 Create `packages/schema/src/provenance.ts`
    - Move `Provenance`, `InvestigationResult`, `PrecomputedAnswer`, `AnswerIndexEntry` and `AnswerIndex` from `packages/investigator/src/provenance.ts` unchanged, importing `Answer` and `EvidenceId` locally
    - Add the five-name export line to `packages/schema/src/index.ts`
    - _Requirements: 12.8, Assumption "Browser-safe imports"_

  - [x] 1.2 Move `provenance.test.ts` into `packages/schema/src/`
    - Move the test file from the investigator, change its imports to `./provenance.js`, and remove the old copy
    - _Requirements: 12.8, 12.10_

  - [x] 1.3 Repoint the investigator to `@spectral/schema`
    - Update imports in `investigate.ts`, `investigate.e2e.test.ts` and `cli/precomputeCommand.ts` from `./provenance.js` to `@spectral/schema`
    - Delete `packages/investigator/src/provenance.ts`
    - In `packages/investigator/src/index.ts`, re-export the five names from `@spectral/schema` so existing consumers and `index.test.ts` keep working
    - _Requirements: 12.8, Assumption "Browser-safe imports"_

  - [x] 1.4 Build and re-run the investigator and schema tests
    - Run `pnpm --filter @spectral/schema build` then `pnpm --filter @spectral/schema test --run` and `pnpm --filter @spectral/investigator test --run`
    - Fix any import or build breakage until both suites pass unchanged in behavior
    - _Requirements: 12.8, 12.10_

- [x] 2. Checkpoint - schema move verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Scaffold `apps/morgue`
  - Create `package.json` (depends on `@spectral/schema`, `@spectral/classifier`, `react`, `react-dom`, `motion`; dev: `vite`, `@vitejs/plugin-react`, `vitest`, `fast-check`, `@testing-library/react`, `jsdom`, `tsx`), strict `tsconfig.json`, `vite.config.ts`, `vitest` config with jsdom, `index.html`, `src/main.tsx`, `src/index.ts`
  - Add scripts `prepare-data`, `build` (`pnpm prepare-data && vite build`) and `test`
  - Add the global theme stylesheet: dark candlelit palette, engraved serif headings, monospace evidence text, visible focus ring, contrast of at least 4.5:1 for body text
  - Confirm no dependency on `@spectral/investigator`
  - _Requirements: 1.8, 12.1, 12.2, 12.3, 12.8, 12.9, 12.10_

- [x] 4. Prepare-data script
  - [x] 4.1 Implement `checkDataSet` in `apps/morgue/scripts/prepare-data.ts`
    - Validate bundles with `parseBundle` and `verifyManifest`, the index with `AnswerIndex`, each answer with `PrecomputedAnswer`
    - Check index fields match the answer file, `file` exists, `bundleId` has a bundle
    - Apply `withoutEvidence` (skipped when `removedEvidenceId` is null) and run `validateCitations`
    - Build issue messages only from file names, IDs and fixed templates, never evidence content
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.10_

  - [x] 4.2 Implement the `run` I/O shell
    - Read `fixtures/captured/*.json` and `public/data`, call `checkDataSet`, copy bundles to `public/data/bundles/`, write `public/data/bundles/index.json`
    - Print file paths and issues, set a non-zero exit code on any issue
    - Gitignore the generated `public/data/bundles/` output if not already ignored
    - _Requirements: 1.1, 1.7, 1.8, 1.9_

  - [x] 4.3 Write property test for `checkDataSet`
    - **Property 16: Prepare-data validation reports every corrupted field and never echoes evidence content**
    - **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.10**

  - [x] 4.4 Write unit tests for the prepare-data script
    - One valid set (exit 0, writes `bundles/index.json`) and one invalid set per failure mode
    - _Requirements: 1.1, 1.6, 1.7, 1.9_

- [x] 5. Data loader
  - [x] 5.1 Implement `apps/morgue/src/data/loader.ts`
    - `resolveDataUrl`, `createDataLoader` with `loadBundles`, `loadAnswerIndex`, `loadAnswer`
    - Validate with `parseBundle`, `verifyManifest`, `AnswerIndex`, `PrecomputedAnswer`
    - Return rejected files rather than throwing, convert fetch failures to the `LoadResult` failure shape, cache answers per session
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.8_

  - [x] 5.2 Write property test for URL resolution
    - **Property 15: Data-loader URLs always resolve under the configured base path**
    - **Validates: Requirements 2.1, 11.7**

  - [x] 5.3 Write property test for bundle round-trip
    - **Property 14: Loaded bundles round-trip through JSON**
    - **Validates: Requirements 2.9**

  - [x] 5.4 Write unit tests for the loader
    - Cover a valid bundle, failed manifest, failed `parseBundle`, invalid index, invalid answer, failed fetch
    - _Requirements: 2.4, 2.5, 2.6, 12.11_

- [x] 6. Checkpoint - data pipeline works
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Pure domain logic
  - [x] 7.1 Implement `src/domain/liveVerdict.ts` and `drawerSort`
    - `classifySafely` wraps `classify` and returns `UNKNOWN` with "could not be classified" on throw
    - `drawerSort` comparator: `collectedAt` newest first, then pod name
    - _Requirements: 3.6, 3.8, 3.9_

  - [x] 7.2 Write property test for drawer ordering
    - **Property 13: Drawer sort order is a valid total order by collection time, tie-broken by pod name**
    - **Validates: Requirements 3.9**

  - [x] 7.3 Implement `src/domain/route.ts`
    - `parseRoute` and `formatRoute` for `#/` and `#/incident/<bundleId>`
    - _Requirements: 4.1, 4.2_

  - [x] 7.4 Write property test for route round-trip
    - **Property 12: Hash route round-trips through a bundle ID**
    - **Validates: Requirements 4.1**

  - [x] 7.5 Implement `presetQuestions(index, bundleId)`
    - Distinct questions with `removedEvidenceId === null`, first-seen order
    - _Requirements: 5.2, 5.3_

  - [x] 7.6 Write property test for preset questions
    - **Property 11: Preset questions are exactly the distinct, bundle-matching, non-removed questions from the index**
    - **Validates: Requirements 5.2**

  - [x] 7.7 Implement `src/domain/quoteMark.ts` (`splitByQuote`)
    - Exact, case-sensitive, first-occurrence-only
    - _Requirements: 7.3, 7.10_

  - [x] 7.8 Write property test for quote marking
    - **Property 7: Quote marking is an exact, case-sensitive, first-occurrence split that reconstructs the content**
    - **Validates: Requirements 7.3, 7.10**

  - [x] 7.9 Implement `initChallenge`, `burn` and `restoreAll` in `src/domain/challenge.ts`
    - Use `withoutEvidence` and `classify`; on failure leave the burned set and working bundle unchanged and set `lastIssue`
    - Holds state in memory only; never write to `localStorage` or `sessionStorage`
    - _Requirements: 9.2, 9.10, 9.13, 9.17, 9.19_

  - [x] 7.10 Write property test that burning never raises a claim level
    - Use bundles from `fixtures/` and arbitrary burn sequences
    - **Property 1: Burning never raises a claim's level**
    - **Validates: Requirements 9.18, 12.12**

  - [x] 7.11 Write property test for working bundle contents
    - **Property 2: Working bundle is the original minus exactly the burned items**
    - **Validates: Requirements 9.19**

  - [x] 7.12 Write property test for failed burns
    - **Property 3: `withoutEvidence` failure leaves the challenge state unchanged except for the issue message**
    - **Validates: Requirements 9.13**

  - [x] 7.13 Write property test for restore
    - **Property 4: Restoring returns the challenge state to its initial value**
    - **Validates: Requirements 9.10, 9.11, 9.12**

- [x] 8. Morgue list and routing
  - [x] 8.1 Implement `App`, `useHashRoute` and the data context
    - Load bundles and index at start, show loading text, rejected-bundle notice, and fetch-failure message with "Try again"
    - Move focus to the main heading on route change; show "No such incident" with a back link for unknown IDs
    - _Requirements: 2.5, 2.6, 2.7, 4.1, 4.2, 4.3, 4.5_

  - [x] 8.2 Implement `HomeScreen` and `Drawer`
    - Tagline, three-step strip, instruction "Open a drawer to question the spirits", Drawers with pod, namespace, trigger, Live_Verdict as text and `collectedAt`
    - Open the incident on click, Enter or Space; sorted with `drawerSort`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.7, 3.8, 3.9, 3.10, 12.4, 12.5_

  - [x] 8.3 Write component tests for home screen and routing
    - Tagline, strip, drawer activation by keyboard, classify-throws fallback, refresh on incident URL, unknown bundle, focus on heading, back link
    - _Requirements: 3.1, 3.5, 3.8, 4.2, 4.3, 4.4, 4.5_

- [x] 9. Incident page and Parchment
  - [x] 9.1 Implement `IncidentPage`, header and question picker
    - Show pod, namespace, trigger, cluster, `collectedAt`, "Back to the morgue" link
    - List preset questions, select the first, "Ask the spirits" button loads the full-bundle answer through the loader
    - Fall back to the Rules_Only answer with the fixed text when no preset exists, and with a notice naming the file when an answer fails to load
    - _Requirements: 4.4, 5.1, 5.2, 5.3, 5.4, 5.11, 5.13, 8.2_

  - [x] 9.2 Implement `Parchment`, `ClaimRow`, `LevelBadge`, `CannotSeeList`, `ProvenanceFooter`
    - Text level with distinct icon or shape per level, one `Citation_Chip` per citation
    - "The spirits cannot see:" list and empty-case text, provenance footer with "pre-computed and validated"
    - Silent answer shows "THE SPIRITS ARE SILENT" with no claims; hypotheses never use "confirmed" or "established"
    - _Requirements: 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.12, 12.5_

  - [x] 9.3 Write component tests for the incident page
    - Header fields, ask loads the full answer, silent rendering, no-preset fallback, failed-answer fallback, hypothesis wording, empty cannot-see text
    - _Requirements: 5.1, 5.4, 5.8, 5.10, 5.11, 5.12, 5.13_

- [x] 10. Evidence board
  - [x] 10.1 Implement `EvidenceBoard`, `EvidenceCard` and `EmptyGrave`
    - Cards sorted by evidence ID with ID, kind, `capturedAt`, monospace preview, "Show full content" and "Show less"
    - Render content through `splitByQuote` segments as text nodes and `<mark>`, never `dangerouslySetInnerHTML`; show content as stored
    - Empty_Grave per `missingEvidence` record with kind and reason; `REMOVED_REASON` shows "burned in Evidence Challenge"
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_

  - [x] 10.2 Write property test for content rendering
    - **Property 8: Evidence content is never interpreted as markup**
    - **Validates: Requirements 6.5, 6.8**

  - [x] 10.3 Write unit tests for the evidence board
    - Expand and collapse, Empty_Grave for missing evidence, burned-reason text
    - _Requirements: 6.3, 6.4, 6.7_

- [x] 11. Claim selection and quote marking
  - [x] 11.1 Implement selected-claim state and wire Parchment to Evidence_Board
    - Activating a claim by click, Enter or Space selects it; activating again clears it
    - Highlight cited cards, apply `<mark>` with an underline in addition to colour, expose "cited by claim <id>" through accessible attributes
    - Scroll the first cited card into view (instant under Reduced_Motion), auto-expand collapsed quotes, citation chip moves focus to its card, absent IDs render a "burned" chip with no link
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.11, 12.6_

  - [x] 11.2 Write property test for citation highlighting
    - **Property 9: Citation highlighting matches exactly the cards cited by the selected claim**
    - **Validates: Requirements 7.2, 7.8**

  - [x] 11.3 Write property test for selection toggling
    - **Property 10: Claim selection is an involution**
    - **Validates: Requirements 7.1, 7.6**

  - [x] 11.4 Write component tests for claim selection
    - Selecting a claim highlights each cited card and marks the exact quote; chip focus move; collapsed-quote auto-expand
    - _Requirements: 7.2, 7.3, 7.5, 7.7, 12.13_

- [x] 12. Checkpoint - Phase 1 complete
  - Ensure all tests pass, ask the user if questions arise.

### Phase 2: Ouija board, Evidence Challenge, change summary

- [x] 13. Ouija board and Planchette
  - [x] 13.1 Implement `src/domain/spelling.ts`
    - `spellPath` returns one step per character with total delay of at most 2000ms; `verdictWord` maps silent answers to `SILENT`
    - _Requirements: 8.3, 8.4, 8.8_

  - [x] 13.2 Write property test for spelling
    - **Property 17: Planchette spelling completes within the time budget and visits the verdict's letters in order**
    - **Validates: Requirements 8.3, 8.4**

  - [x] 13.3 Implement `OuijaBoard` (SVG + Motion)
    - Alphabet, digits, YES, NO, GOODBYE; animate the planchette along `spellPath`; show the verdict word in text
    - `aria-live` region announced once per ask; skip animation under Reduced_Motion and place the planchette on the last letter
    - A new ask completes the running spelling at once; show "Pick a question, then press Ask the spirits" before the first ask; no sound
    - Parchment stays in the DOM while spelling
    - _Requirements: 8.1, 8.3, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 12.6, 12.7_

  - [x] 13.4 Write component tests for the board
    - SVG contents, `aria-live` once per ask, Reduced_Motion shows the verdict without animation, restart of an in-flight spelling
    - _Requirements: 8.1, 8.5, 8.7, 8.9, 12.15_

- [x] 14. Burn and Restore all
  - [x] 14.1 Implement `selectDisplayedAnswer` in `src/domain/challenge.ts`
    - Return the precomputed variant only for the exact single-burn match (or zero burns with `removedEvidenceId === null`); otherwise rules-only findings from `classify`
    - _Requirements: 9.4, 9.5_

  - [x] 14.2 Write property test for variant selection
    - **Property 5: Exact-single-burn selects the matching precomputed variant, and nothing else does**
    - **Validates: Requirements 9.4, 9.5**

  - [x] 14.3 Implement `useIncidentState`
    - Compose `ChallengeState`, question, selected claim and the answer cache; keep the burned set when the question changes
    - Keep or clear the selected claim after a burn depending on whether the claim still exists
    - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.14, 9.15, 9.16, 10.4, 10.5_

  - [x] 14.4 Add "Burn" and "Restore all" UI
    - "Burn" button with accessible name "Burn evidence <id>" on each card; replace the burned card with an Empty_Grave in place (transition skipped under Reduced_Motion)
    - "Restore all" disabled when nothing is burned, otherwise enabled with the burned count; show the "rules only" label and `lastIssue` message
    - Show "burn would change" hints only after a first burn
    - Respell the Ouija board when the displayed answer changes
    - _Requirements: 9.1, 9.3, 9.5, 9.10, 9.11, 9.12, 9.13, 9.16, 10.3, 10.6, 12.4_

  - [x] 14.5 Write component tests for the Evidence Challenge
    - Burn removes the card, shows an Empty_Grave, updates the verdict; Restore all enable/disable; selection kept or cleared; no `localStorage` or `sessionStorage` writes across a burn sequence
    - _Requirements: 9.1, 9.3, 9.10, 9.11, 9.12, 9.17, 10.4, 12.14_

- [x] 15. Change summary and feedback
  - [x] 15.1 Implement `src/domain/changeSummary.ts` (`diffAnswers`)
    - Claim level lines, verdict line only when different, one line per added `cannotEstablish` entry
    - _Requirements: 9.6, 9.7, 9.8_

  - [x] 15.2 Write property test for the change summary
    - **Property 6: Change summary lines match the before/after answers exactly, and are empty for identical answers**
    - **Validates: Requirements 9.6, 9.7, 9.8, 9.9**

  - [x] 15.3 Implement `ChangeSummary` UI and burn feedback
    - Show after each burn, with "No change: the remaining evidence supports the same answer" when empty
    - Move focus to the summary heading, show "Burn another card, ask a different question, or Restore all", and show the "less certain" message when a burn lowers the verdict to `UNKNOWN`
    - _Requirements: 9.6, 9.9, 10.1, 10.2, 10.7, 12.4_

  - [x] 15.4 Write component tests for the summary
    - Summary lines after a burn, no-change text, focus move, UNKNOWN message
    - _Requirements: 9.9, 10.1, 10.7, 12.14_

- [x] 16. Checkpoint - Phase 2 complete
  - Ensure all tests pass, ask the user if questions arise.

### Phase 3: Deploy

- [x] 17. GitHub Pages deployment
  - [x] 17.1 Configure the Vite base path
    - In `apps/morgue/vite.config.ts`, read `base` from an env var at build time: `/spectral-evidence/` for the Pages build, `/` for local development
    - Make the loader use `import.meta.env.BASE_URL` for data URLs
    - _Requirements: 11.2, 11.7_

  - [x] 17.2 Add `.github/workflows/deploy.yml`
    - Install with `pnpm`, run the Morgue tests, run the build (including prepare-data), publish to GitHub Pages
    - Stop before publishing on test or prepare-data failure; grant only `contents: read`, `pages: write`, `id-token: write`; read no secrets
    - _Requirements: 11.1, 11.3, 11.4, 11.5, 11.6, 11.8_

  - [x] 17.3 Write a build-output test
    - Assert the built output contains no `LLM_API_KEY` value or `.env` content and that data URLs resolve under the base path
    - _Requirements: 11.6, 11.7, 12.9_

- [x] 18. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Property tests run at least 100 iterations and carry a comment such as `// Feature: morgue-ui, Property 1: Burning never raises a claim's level`.
- Property 1 is the Evidence Challenge guarantee and is placed in Phase 1 so it protects the feature before the UI is built.
- Pure domain logic in `apps/morgue/src/domain` is built and tested before the React components that use it.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4"] },
    { "id": 3, "tasks": ["2"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4.1", "5.1", "7.1", "7.3", "7.5", "7.7", "7.9"] },
    { "id": 6, "tasks": ["4.2", "4.3", "5.2", "5.3", "7.2", "7.4", "7.6", "7.8", "7.10", "7.11", "7.12", "7.13"] },
    { "id": 7, "tasks": ["4.4", "5.4"] },
    { "id": 8, "tasks": ["6"] },
    { "id": 9, "tasks": ["8.1"] },
    { "id": 10, "tasks": ["8.2", "9.1"] },
    { "id": 11, "tasks": ["8.3", "9.2", "10.1"] },
    { "id": 12, "tasks": ["9.3", "10.2", "10.3", "11.1"] },
    { "id": 13, "tasks": ["11.2", "11.3", "11.4"] },
    { "id": 14, "tasks": ["12"] },
    { "id": 15, "tasks": ["13.1", "14.1", "15.1"] },
    { "id": 16, "tasks": ["13.2", "13.3", "14.2", "14.3", "15.2"] },
    { "id": 17, "tasks": ["13.4", "14.4"] },
    { "id": 18, "tasks": ["14.5", "15.3"] },
    { "id": 19, "tasks": ["15.4"] },
    { "id": 20, "tasks": ["16"] },
    { "id": 21, "tasks": ["17.1"] },
    { "id": 22, "tasks": ["17.2"] },
    { "id": 23, "tasks": ["17.3"] },
    { "id": 24, "tasks": ["18"] }
  ]
}
```
