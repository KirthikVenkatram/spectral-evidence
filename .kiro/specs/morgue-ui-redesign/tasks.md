# Implementation Plan: Morgue UI Redesign

## Overview

Presentation-only redesign of `apps/morgue` from the approved Mockup (`docs/mockup/incident.dc.html`, `docs/mockup/home.dc.html`, README in the same folder). Sizes, colours and animations come from the "Mockup measurements" tables in `design.md`. TypeScript strict, pnpm only, Vitest and fast-check. No change to `packages/*`, `src/data/`, `scripts/`, `public/data/` or existing `src/domain/` files. Existing tests keep passing, except those listed in the "Test changes" table of `design.md`, which are updated in the task that causes the change.

Run `pnpm --filter @spectral/morgue test --run` and `pnpm --filter @spectral/morgue typecheck` after every task. Stop and report if the same failure happens twice. Use only synthetic fixtures. Never open `.env` or `.env.*`. Build any secret-shaped test value with `packages/investigator/src/testing/fake-secrets.ts`.

## Tasks

- [x] 1. Record the Mockup measurements
  - Read `docs/mockup/README.md`, `incident.dc.html` and `home.dc.html`
  - Write the "Mockup measurements" and "Mockup deviations" tables in `design.md`, and the mockup-driven decisions in `requirements.md`
  - Note that `support.js` is missing, so the Mockup cannot be rendered; fidelity is audited by value (Task 16)
  - _Requirements: 15.1, 15.2, 15.3_

- [x] 2. Tokens, fonts and global theme
  - [x] 2.1 Create `src/styles/tokens.css` and `src/styles/motion.css`; rewrite `src/styles/theme.css`
    - Tokens and keyframes from the Mockup, body, headings, link colours, `mark` (with underline), `.visually-hidden`, `.evidence-text`, `.hit`, violet `:focus-visible`, one `prefers-reduced-motion` block
    - _Requirements: 1.1, 1.3 to 1.6, 10.8, 12.1, 12.2_
  - [x] 2.2 Add the Google Fonts `<link>` tags (Mockup URL) to `apps/morgue/index.html`
    - _Requirements: 1.2, 1.7_
  - [x] 2.3 Write `src/styles/tokens.test.ts`
    - Assert token values, compute contrast with alpha blending for a `TEXT_PAIRS` table (4.5:1) and component borders and focus ring (3:1), assert muted is not used for small text pairs
    - _Requirements: 1.1, 12.3, 12.4_
  - [x] 2.4 Write `src/styles/a11y.css.test.ts`
    - Read the CSS as text: focus ring, `.hit` rule with 44px, reduced-motion block with `animation: none` and `transition: none`
    - _Requirements: 12.1, 12.2, 10.8_
  - [x] 2.5 Run the morgue tests, including `scripts/build-output.test.ts` unchanged
    - _Requirements: 13.5_

- [x] 3. Reduced-motion hook, aurora and shell primitives
  - [x] 3.1 Implement `src/hooks/useReducedMotion.ts` and `useReducedMotion.test.ts`
    - True, false, missing `matchMedia`, change event, unsubscribe on unmount
    - _Requirements: 10.8, 10.9_
  - [x] 3.2 Implement `Aurora.tsx` (variants `home` and `incident`) and render it from `App.tsx` inside the root wrapper; restyle the loading, failure and rejected-bundle states of `App.tsx` keeping every string and role
    - _Requirements: 2.1, 2.2, 2.6_
  - [x] 3.3 Implement `.glass`, `.btn`, `.btn--primary` (sweep) and `.btn--ghost` classes
    - _Requirements: 2.3, 2.4, 2.7_
  - [x] 3.4 Write `Aurora.test.tsx`
    - Two layers, `aria-hidden`, not focusable, correct variant per route, `data-motion="off"` under reduced motion
    - _Requirements: 2.1, 2.2, 2.6_

- [x] 4. Pure view helpers
  - [x] 4.1 Implement `incidentTime.ts`, `timeline.ts`, `caseStats.ts`, `evidenceSummary.ts`, `claimSource.ts` and `previewSample.ts` in `src/domain/`
    - Confirm field names against every file in `fixtures/captured/` (and the bundles in `public/data/bundles/`) and update the timeline table in `design.md` where a fixture differs
    - try/catch around every parse; quotes located with `indexOf` on the raw content
    - _Requirements: 3.4, 4.2, 4.3, 4.6, 4.8, 6.7, 11.3, 11.5, 11.7_
  - [x] 4.2 Write unit tests for each helper
    - One case per rule, fallbacks, malformed content, Grimstone pick and fallback, preview results (verdict change, level change, no change, not computable)
    - _Requirements: 3.4, 4.7, 11.3, 11.5_
  - [x] 4.3 Write `timeline.property.test.ts`
    - **Property 1: Timeline events are quoted verbatim from existing evidence**
    - **Property 2: The timeline never fails on malformed content**
    - **Validates: Requirements 4.3, 4.6, 14.4**

- [x] 5. Checkpoint - helpers, tokens, shell
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Incident header and timeline strip
  - [x] 6.1 Implement `IncidentHeader.tsx`, `VerdictTile.tsx`, `TimelineStrip.tsx` and CSS from the Mockup
    - Breadcrumb bar, eyebrow, `h1` with accent phrase, chips, hidden `<dl>`, verdict tile, timeline `ol aria-label="Timeline"`
    - _Requirements: 3.1 to 3.8, 4.1 to 4.8_
  - [x] 6.2 Wire into `IncidentPage.tsx`
    - Timeline from the original bundle with `presentIds` from the Working_Bundle; keep the focus-after-burn effect and `h1 tabIndex={-1}`
    - _Requirements: 3.4, 4.4, 4.5_
  - [x] 6.3 Write `IncidentHeader.test.tsx` and `TimelineStrip.test.tsx`
    - Title phrase and fallback, chips with redacted count, breadcrumb links and names, Restore all states, tile text and no "rules only", timeline order, buttons call `focusCard`, burned event, empty text, reduced motion
    - _Requirements: 3.1 to 3.8, 4.1 to 4.7, 9.4_
  - [x] 6.4 Update existing tests for the header
    - `HomeScreen.test.tsx` incident `h1` and back-link lookups, `IncidentPage.test.tsx` facts
    - _Requirements: 14.2_

- [x] 7. Evidence column
  - [x] 7.1 Implement `FilterControl.tsx`, add `variant` and `citedBy` to `EvidenceCard.tsx`, rework `EvidenceBoard.tsx` (optional `citedIds`, `claims`), restyle `EmptyGrave.tsx`
    - Cited cards (pulse, flame button), rows (summary, kind, expand, Burn), Gone section, keep the imperative handle and the scroll and focus effects
    - _Requirements: 6.1 to 6.12_
  - [x] 7.2 Pass `citedIds` and `claims` from `IncidentPage.tsx`
    - _Requirements: 6.5, 6.7_
  - [x] 7.3 Write `FilterControl.test.tsx` and `EvidenceBoard.redesign.test.tsx`
    - Default All, counts, each filter and empty sentences, cards versus rows, order, burn from each, Gone rows, data attributes, expansion, text-only rendering
    - **Property 7: Filters never change challenge state**
    - **Validates: Requirements 6.1 to 6.12**
  - [x] 7.4 Update existing tests listed in `design.md`
    - Shared `burnButton(id)` helper, Gone assertions replace grave-position assertions
    - _Requirements: 6.10, 14.2_

- [x] 8. Burn dissolve
  - [x] 8.1 Implement the dissolve ghost in `EvidenceBoard`
    - Rect capture in a layout effect, 600 ms Motion animation, `aria-hidden`, `inert`, no text nodes, 700 ms safety timer, skipped under reduced motion; state changes are never delayed
    - _Requirements: 10.4, 10.5, 10.6, 10.8_
  - [x] 8.2 Add the dissolve tests to `EvidenceBoard.redesign.test.tsx`
    - Ghost appears, has no text, `aria-hidden`, removed after 600 ms (fake timers), Gone row present at once, none under reduced motion
    - _Requirements: 10.4 to 10.6, 10.8_

- [x] 9. Checkpoint - evidence column
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Dial column
  - [x] 10.1 Rebuild `OuijaBoard.tsx` and `OuijaBoard.css`
    - 340px layered dial, SVG letters on radius 140 (A at top, clockwise), YES, NO, lens (46px) with spring moves and idle float, lit letters, centre caption, gradient word, `summary` prop; keep props, exports, test ids, live region, reduced-motion branch
    - _Requirements: 7.3 to 7.8, 7.12_
  - [x] 10.2 Implement `QuestionPicker.tsx` and the Summon button; update `INSTRUCTION_TEXT`
    - Label, read-only input, chips as radio fieldset, button "Summon the answer" as Primary_Button
    - _Requirements: 7.1, 7.2, 7.9_
  - [x] 10.3 Restyle `ChangeSummary.tsx` as the Result_Ribbon (optional `burnedIds` prop) and place the next-action text and messages in the Dial column
    - _Requirements: 7.10, 7.11_
  - [x] 10.4 Write `OuijaBoard.geometry.property.test.tsx`
    - **Property 4: Dial letters sit on one circle, in order**
    - **Property 5: Spelling stays within the budget**
    - **Validates: Requirements 7.3, 7.4, 14.6**
  - [x] 10.5 Update `OuijaBoard.test.tsx` and the four `IncidentPage*.test.tsx` files for the new button name and dial
    - Add: centre structure, summary outside the live region, ring `aria-hidden`, lit letters
    - _Requirements: 7.3 to 7.12, 14.2_

- [x] 11. Answer column
  - [x] 11.1 Implement `CertaintyMeter.tsx`; restyle `LevelBadge.tsx`, `ClaimRow.tsx` (variants), `Parchment.tsx`, `CannotSeeList.tsx`, `ProvenanceFooter.tsx`
    - Answer card, supporting facts, chips with quotes, dashed "can't see" card, provenance chips, `RulesOnlyLabel` inside the `h2`, silent state
    - _Requirements: 8.1 to 8.13, 9.1, 9.3_
  - [x] 11.2 Write `CertaintyMeter.test.tsx`, `Parchment.test.tsx` and `Parchment.label.property.test.tsx`
    - **Property 6: Certainty meter reflects the level**
    - **Property 3: Exactly one source label**
    - Pill styles by level, hypothesis wording, silent answer, chips live and burned, selection
    - **Validates: Requirements 8.1 to 8.13, 9.1, 9.5, 14.5**
  - [x] 11.3 Write the Rules_Only tests in `IncidentPage.redesign.test.tsx`
    - Present for two burns, single burn with no variant, failed load, no preset question; absent for a matching variant and the full answer; at most one element contains "rules only"
    - _Requirements: 9.1 to 9.4_
  - [x] 11.4 Update `IncidentPage.test.tsx`, `.challenge` and `.claimSelection` for the new label, heading and chip names
    - _Requirements: 8.5, 8.9, 9.3, 14.2_

- [x] 12. Checkpoint - dial and answer
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Layout and threads
  - [x] 13.1 Build the flex column layout in `IncidentPage.tsx` and its CSS
    - Basis values `320 / 420 / 340`, gap 20, DOM order, `min-width: 0`, no horizontal scroll at 360px
    - _Requirements: 5.1 to 5.5_
  - [x] 13.2 Implement `ThreadOverlay.tsx`
    - Anchors, Bézier paths, `ResizeObserver`, throttled scroll and resize, `pathLength` over 0.3 s, `aria-hidden`, no pointer events, instant under reduced motion
    - _Requirements: 10.1 to 10.3_
  - [x] 13.3 Write `ThreadOverlay.test.tsx`
    - One path per cited visible card, none after deselect, none for filtered-out cards, missing anchor skipped, 0.3 s duration (Motion mocked), instant under reduced motion
    - _Requirements: 10.1 to 10.3_
  - [x] 13.4 Write `IncidentPage.redesign.test.tsx` Evidence Challenge regression
    - Burn from a cited card and from a row: leaves live list, appears in Gone, verdict updates, ribbon shows, focus moves to its heading, Restore all restores; claim selection scrolls to the first cited card; chip focuses the card; burned chip shows "burned"
    - _Requirements: 13.6, 14.7, 10.1, 8.5_

- [x] 14. Home screen
  - [x] 14.1 Rebuild `HomeScreen.tsx` with `HomeHeader`, hero, `PreviewCard.tsx`, case grid, steps and footer; restyle `Drawer.tsx`
    - Scroll buttons that focus headings and leave `location.hash` alone, Grimstone pick, GitHub link, `rise` entrance, verdict pills, evidence bar, hover and focus lift
    - _Requirements: 11.1 to 11.10_
  - [x] 14.2 Write `HomeScreen.redesign.test.tsx` and update `HomeScreen.test.tsx`
    - Single `h1` with the tagline name, hero actions, Grimstone pick and fallback, scroll and focus without a hash change, preview content and empty text, one card per bundle with verdict, counts and collected time, steps, footer, reduced motion
    - _Requirements: 11.1 to 11.10, 14.2_

- [x] 15. Accessibility pass
  - [x] 15.1 Apply 44px hit areas and focus rings to every interactive class
    - Filter buttons, chips, timeline buttons, citation chips, burn buttons, case cards, hero and header controls
    - _Requirements: 12.1, 12.2_
  - [x] 15.2 Write `IncidentPage.a11y.test.tsx` and extend `a11y.css.test.ts`
    - Tab order matches visual order, accessible names, one `h1` and one `main`, focus on the ribbon heading after a Burn, state present as text; CSS: hit rule on each interactive class, reduced-motion block covers every keyframe
    - _Requirements: 12.5 to 12.7, 10.8_
  - [x] 15.3 Write the reduced-motion matrix test
    - For each animated element stub `matchMedia` to reduce and assert `data-motion="off"` and the final state
    - _Requirements: 10.8, 2.6, 3.8, 6.12, 7.12, 11.10_

- [x] 16. Final verification
  - [x] 16.1 Run `pnpm --filter @spectral/morgue typecheck`, `test --run` and `build`; confirm `git diff --stat` shows no change under `packages/`, `src/data/`, `scripts/`, `public/data/` or existing `src/domain/` files
    - _Requirements: 13.1 to 13.5, 14.2_
  - [x] 16.2 Audit the CSS against the Mockup measurements, value by value, and list the remaining differences
    - _Requirements: 15.1 to 15.3_
  - [x] 16.3 Add a dated entry to `docs/kiro-journal.md`
    - Decisions, checks run, remaining differences
    - _Requirements: 15.3_
  - [x] 16.4 Checkpoint - redesign complete
    - Ensure all tests pass, ask the user if questions arise.
