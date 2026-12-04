# Implementation Plan: Morgue UI Séance Restyle

## Overview

Restyle `apps/morgue` to the Séance look of `docs/mockup-v2`, in TypeScript with React, Vite, Vitest and fast-check. The work follows the delivery order of Requirement 20.1. Each group ends with one conventional commit that is not pushed. A final task runs `pnpm -r test` and `pnpm --filter morgue build` and reports failures as they are.

## Ground rules for every task

- Touch nothing in `packages/*`. Touch nothing in `public/data/*`.
- Behaviour tests in `apps/morgue/src/domain` and `apps/morgue/src/hooks` stay byte-for-byte unchanged. Add new test files next to new code. Do not edit an existing domain or hook test file.
- Existing domain and hook exports keep their names, signatures and output. Add new behaviour as new exports or new files. In particular, do not change the output of the existing `verdictLine`. Put the "<level> · <id>" and "from trigger" wording in new functions (see 3.1).
- Update only the assertions of Visual_Tests (`*.redesign.test.tsx`, `tokens.test.ts`, `IncidentPage.layout.test.ts`, `a11y.css.test.ts`, the styling checks in `clickThroughFixes.test.tsx`). Leave all other tests unchanged.
- Never open or read `.env` or `.env.*`. Only `.env.example` may be read.
- Write no secret-shaped literal anywhere. If a test needs one, build it at runtime with `packages/investigator/src/testing/fake-secrets.ts`.
- Add no runtime dependency to any `package.json`.
- Test commands run once, for example `pnpm --filter morgue exec vitest run <paths>`. Never start watch mode.
- Tests are not marked optional in this plan. The regression tests for truthfulness fixes 1-11 (Requirement 18.1-18.11) and the property tests are required work, and none may be skipped.
- Commit tasks stage named files only (no `git add -A`), use a conventional commit message, and never push.

## Tasks

- [x] 1. Tokens, fonts and background
  - [x] 1.1 Load the four web fonts in `apps/morgue/index.html`
    - Add Google Fonts links for Cinzel, IM Fell English, Inter and JetBrains Mono with `display=swap` and `preconnect`.
    - _Requirements: 3.1, 19.3_

  - [x] 1.2 Rewrite `src/styles/tokens.css`, `theme.css` and `motion.css`
    - `tokens.css`: define every Requirement 2 token (`--bg`, `--panel-top`, `--panel-bottom`, `--line`, `--bone`, `--bone-hi`, `--muted`, `--paper`, `--paper-hi`, `--paper-lo`, `--tag`, `--ink`, `--amber`, `--mint`, `--mint-hl-bg`, `--mint-hl-fg`, `--mint-line`, `--ember`, `--ember-ink`), the four font tokens with system fallback stacks, `--hit`, and `--focus-ring: var(--amber)`. Define no violet colour.
    - `theme.css`: warm radial body background with a fixed edge vignette, `h1`-`h4` in `--font-accent`, `.panel` (opaque) replacing `.glass`, a `.paper` utility, a solid amber `.btn--primary` with no `sweep` animation, hover rules (buttons brighten 6%, links amber, pointer cursor on Controls only), and the existing reduced-motion block.
    - `motion.css`: define `flicker`, `sway`, `drift-a`, `drift-b`, `mote-rise`, `pulse-amber`, `pulse-mint` and `rise`. Drop the old keyframes that nothing uses.
    - Keep old token aliases only where a component CSS file has not been migrated yet. Remove every alias by the end of group 11.
    - _Requirements: 2.1-2.8, 3.2, 3.3, 3.4, 3.5, 14.9, 17.1, 17.2_

  - [x] 1.3 Stop rendering Aurora
    - Remove the Aurora mount from the app shell and pages. Keep `Aurora.tsx`, `Aurora.css` and `Aurora.test.tsx` in the repository.
    - _Requirements: 3.6_

  - [x] 1.4 Rewrite the token and keyframe visual tests
    - `tokens.test.ts`: assert the Requirement 2 names and hex values and the contrast pairs from the design table against `--bg` `#0B0908`, using the existing colour helpers.
    - `a11y.css.test.ts`: change the keyframe-name list to the new set and keep every other check as it is.
    - Add a sweep test: no violet colour and no `--teal`, `--violet`, `--rose` or `--glass` reference remains in files that were migrated (extend the sweep as groups finish).
    - _Requirements: 2.1-2.8, 14.3, 18.10_

  - [x] 1.5 Commit group 1
    - Run `pnpm --filter morgue exec vitest run src/styles` and the touched test files. Stage the files from 1.1-1.4 by name.
    - Commit: `feat(morgue): add seance tokens, fonts and background`. Do not push.

- [x] 2. Home page: header, hero, drawers, how it works, footer
  - [x] 2.1 Add `src/domain/teaserLines.ts`
    - Export `TeaserLine`, `teaserLines(index, bundleId, answerByFile, extraEvidenceId)` and `formatTeaserLine(line)`, as specified in the design.
    - Return a line for each single-burn variant whose verdict differs from the full variant, plus the entry for `extraEvidenceId`. Skip entries whose answer file is missing. Never throw.
    - Export both from the domain barrel only if the barrel already exists.
    - _Requirements: 4.6, 4.3_

  - [x] 2.2 Write property tests for `teaserLines`
    - Create `src/domain/teaserLines.property.test.ts` with fast-check, at least 100 runs, tagged with the feature name.
    - **Property 1: Teaser lines only report variants that changed verdict, or the required extra evidence id**
    - **Property 2: Teaser line text follows the fixed template**
    - **Validates: Requirements 4.6, 4.3**

  - [x] 2.3 Restyle `HomeHeader`
    - Wax-drop logo with a mint eye, "Spectral Evidence", anchors "How it works" and "Cases", GitHub button. Anchors and button get the `hit` class.
    - _Requirements: 5.1, 14.1_

  - [x] 2.4 Add `ToeTag.tsx` with a co-located test
    - Props `{ tone: "ember" | "mint" | "plain"; rotate?: number; children }`. One clip-path polygon with a punched hole. Decorative shape only. It is never a Control.
    - Test the three tones, the `rotate` style and that children render.
    - _Requirements: 1.2, 4.2, 6.6, 14.4_

  - [x] 2.5 Restyle `Drawer`
    - Hanging toe tag with a handle bar, a hole, "CASE 00n", a red verdict stamp with the verdict as text, pod name in JetBrains Mono, "namespace · trigger", an "evidence n/total" bar from `caseStats`, and the collected time. Amber border and "Featured · the Grimstone case" label on the Featured_Case. Hover and focus styling as in Requirement 15.10 (static styles here, timings in group 9).
    - Keep one Drawer per bundle in `bundles/index.json`, Enter and click opening the incident.
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 5.6, 14.4_

  - [x] 2.6 Restyle `PreviewCard` and feed it real teaser lines
    - Read `answerIndex` and the loader from `useMorgueData()`. Call `teaserLines` for bundle `dd7bede6` with extra id E007. Render each line with `formatTeaserLine`. Show the compact mini board, the paper answer card and the heading "DRAWER 005" derived from the Featured_Case position and namespace.
    - Leave `previewSample.ts` in place and unchanged.
    - _Requirements: 4.6, 4.7, 4.3_

  - [x] 2.7 Restyle `HomeScreen`
    - Eyebrow pill, headline "No spectral evidence." with the italic amber "Only what the pod left behind.", body copy from Mockup_V2, amber "Open the Grimstone case" button with candle icon (opens `dd7bede6` through `pickGrimstone`), outline "Browse cases" button (scrolls to the morgue section), heading "The morgue" with "n cases · pick a drawer", the three framed "How it works" panels "I · 01 Capture", "II · 02 Classify", "III · 03 Interrogate" with line icons, and the three-line footer. Follow `Morgue.dc.html` at 1100px and wider. One `h1`.
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.7, 5.8, 4.4, 14.8_

  - [x] 2.8 Update home tests
    - Update `HomeScreen.test.tsx`, `HomeScreen.redesign.test.tsx`, `Drawer` and `PreviewCard` tests for the new markup and classes. Keep prop, callback and keyboard assertions.
    - Add a test that `src` contains no hard-coded pod name, verdict, count or teaser text (scan source files, excluding tests and fixtures).
    - Add a regression test that `pickGrimstone` selects the `dd7bede6` bundle (Requirement 18.3, first half).
    - Add `PreviewCard` tests that teaser lines match `public/data/index.json` for `dd7bede6`.
    - _Requirements: 1.5, 4.1-4.7, 5.4, 5.6, 18.3_

  - [x] 2.9 Commit group 2
    - Run the touched home, domain and component tests. Stage by name.
    - Commit: `feat(morgue): restyle home page with drawers and real teaser lines`. Do not push.

- [x] 3. Incident page: header, verdict tile, timeline, three-column layout
  - [x] 3.1 Add trigger-only verdict helpers without changing `verdictLine`
    - In a new file `src/domain/verdictLabel.ts` (new file, so `verdictClaim.ts` and its test stay unchanged), export `isTriggerOnly(verdict, claims)` (true when `verdictClaim` finds a claim with no citations) and `verdictLabel(verdict, claims, trigger)`. It returns "<level> · <id>" for a citing claim, "<VERDICT> · from trigger <trigger>" for a trigger-only verdict, and never "no claim supported" in that case. When no claim exists it returns "no claim supported".
    - Import `verdictClaim` from the existing module. Do not edit it.
    - _Requirements: 6.7, 6.8, 6.9, 6.10, 18.11_

  - [x] 3.2 Write property tests for the verdict label
    - Create `src/domain/verdictLabel.property.test.ts`, at least 100 runs.
    - **Property 3: A citing claim's verdict line always reports that claim's level and first citation**
    - **Property 4: A trigger-only verdict never reads "no claim supported" and always names its trigger**
    - **Validates: Requirements 6.7, 6.9, 6.10, 18.11**

  - [x] 3.3 Restyle `IncidentHeader`
    - Breadcrumb (logo, "Cases", pod name in JetBrains Mono), pill "rules running in your browser" with a mint live dot, "Restore all" disabled and dimmed with no burn and amber outline when enabled, eyebrow "CASE 00n · NAMESPACE · CONTEXT", `h1` pod name with italic amber "died at HH:MM" from `incidentTime`, and three `ToeTag` chips (trigger in ember ink, "n evidence · m missing", "n secrets redacted") from `caseStats`.
    - _Requirements: 6.1-6.6, 14.8_

  - [x] 3.4 Restyle `VerdictTile`
    - Double ember border, "RULES VERDICT", verdict in Cinzel ember, and the line from `verdictLabel(..., bundle.trigger)`. Read verdict, level and id from `liveVerdict` and `verdictClaim` only. Read nothing from an LLM claim.
    - _Requirements: 6.7, 6.8, 6.9, 18.1, 18.11_

  - [x] 3.5 Restyle `TimelineStrip`
    - Up to 4 events from `timelineEvents` as "time · evidence id" with a label. Show fewer events when fewer exist, with no placeholder. A burned event shows a struck label, a dashed ember rule, an ember dot and a "burned" tag.
    - _Requirements: 6.11, 6.12, 6.13, 14.4_

  - [x] 3.6 Desktop three-column layout in `IncidentPage`
    - At 1100px and wider: Evidence, "Ask the spirits", "The spirits answer", with the opaque panel surfaces. Use explicit grid placement. Use no CSS `order` property. Keep `IncidentPage.layout.test.ts` rules (no `order`, no intermediate layout).
    - _Requirements: 7.1, 7.4, 7.6_

  - [x] 3.7 Use one wording for trigger-only verdicts on the tile and the board
    - In `IncidentPage.tsx`, compute the board `summary` with `isTriggerOnly` and `verdictLabel`, so the OuijaBoard summary line reads the same as the VerdictTile. Keep the `OuijaBoardProps` shape.
    - _Requirements: 6.10, 18.11_

  - [x] 3.8 Update incident header, verdict, timeline and layout tests
    - Update `IncidentHeader.test.tsx`, `TimelineStrip.test.tsx` and `IncidentPage.layout.test.ts` for the new markup, classes and grid.
    - Add `VerdictTile.test.tsx`: shows classifier verdict, level and id, and never an LLM claim (Requirement 18.1).
    - Add a test that a trigger-only bundle reads "DELETED · from trigger pod_deleted" in the VerdictTile and the same string in the OuijaBoard summary (Requirement 18.11), using the existing `grimstone-deleted-pod` bundle.
    - _Requirements: 1.5, 6.1-6.13, 7.1, 18.1, 18.11_

  - [x] 3.9 Commit group 3
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): restyle incident header, verdict tile, timeline and desktop layout`. Do not push.

- [x] 4. Evidence column
  - [x] 4.1 Restyle `FilterControl`
    - Tabs All, Cited and Missing with counts and `aria-pressed`. Plain flat style, no texture, 44px targets.
    - _Requirements: 8.2, 14.1, 14.7_

  - [x] 4.2 Restyle `EvidenceCard` (card variant)
    - Paper_Card with a red pin, id, kind tag and "cited · a1 a3". Dashed inset excerpt from `excerptFor`. "Show full content" button and an ember-outline "Burn and ask again" button whose accessible name contains the id.
    - _Requirements: 8.6, 8.7, 8.9, 14.7_

  - [x] 4.3 Highlight cited quotes in the evidence text
    - Keep the exact `quoteMark` positions. Style the cited quote spans with mint tokens (default, unselected state). Selected-claim styling comes in group 7.
    - _Requirements: 8.8_

  - [x] 4.4 Restyle `EvidenceBoard` compact rows and heading
    - Heading "Evidence" with "what the pod left behind". Not-cited items as compact rows under "NOT CITED": id, one-line `evidenceSummary`, kind tag, ember "Burn" button with the id in its accessible name, faint warm hover background. Never show a lone "{" as a summary. All, Cited and Missing tab filtering as specified.
    - _Requirements: 8.1, 8.3, 8.4, 8.5, 8.11, 8.12, 8.14_

  - [x] 4.5 Restyle `EmptyGrave` and the Gone list
    - "Gone n". Burned items first, with an ember border, "burned by you · ask again to see what changes" and a "burned" tag. Then missing items with a dashed border, a struck id, the reason and a "missing" tag. Use `ToeTag` where a tag shape is needed.
    - _Requirements: 8.13, 14.4_

  - [x] 4.6 Update evidence tests and add regression tests
    - Update `EvidenceBoard.test.tsx`, `EvidenceBoard.redesign.test.tsx`, `EvidenceCard` tests and `FilterControl` tests for the new markup.
    - Add a test that cited cards show an excerpt and a "Show full content" button (Requirement 18.4).
    - Add a test that compact rows show a readable summary and never a lone "{", run across every fixture bundle (Requirement 18.5).
    - _Requirements: 1.5, 8.1-8.14, 18.4, 18.5_

  - [x] 4.7 Commit group 4
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): restyle evidence column as case-file paper`. Do not push.

- [x] 5. Board: OuijaBoard states, spelling, question chips, summon, ChangeSummary
  - [x] 5.1 Restyle `QuestionPicker`
    - Question field plus chips from `presetQuestions`, the precomputed question first, selected chip outlined in amber. Click and Enter select. Plain control style.
    - _Requirements: 9.1, 9.2, 14.7_

  - [x] 5.2 Redraw `OuijaBoard` as an SVG wood board
    - Wood board with grain, sun and moon glyphs, YES and NO, two-row arched alphabet, digits 1 to 0, GOOD BYE, brass planchette with a lens. Keep `OuijaBoardProps`, the exported constants and the `spellPath` and `verdictWord` contract. If `buildLayout` geometry changes, keep its exported names and update only its visual assertions. All decorative layers `aria-hidden`.
    - _Requirements: 9.3, 14.5_

  - [x] 5.3 Board states, long words and announcements
    - Render waiting, spelling, answered and silent as in `BoardStates.dc.html`. Answered shows the glowing mint Cinzel verdict and "<level>, by <id>". Silent lights GOOD BYE and shows no word. Scale ROLLOUT, DELETED and UNKNOWN with `dialFontSize`. Announce the word once through an `aria-live="polite"` region, never per letter.
    - _Requirements: 9.4, 9.5, 9.6, 9.7, 9.11_

  - [x] 5.4 "Summon the answer" button
    - Full-width amber button with a candle icon. It respells the word for the current question and burn state. While spelling it is disabled with `aria-busy="true"`.
    - _Requirements: 9.8, 9.9, 9.10_

  - [x] 5.5 Restyle `ChangeSummary`
    - Title "What changed", "<id> burned" in ember, mono rows "status: collected → gone" and "verdict: A → B" (or "verdict: A (unchanged)"), double ember border, and the line "Burn another card, ask a different question, or Restore all" with "Restore all" as a link. Diff classifier finding ids and the verdict only.
    - _Requirements: 12.4, 12.9, 12.10, 12.11_

  - [x] 5.6 Update board tests and add regression tests
    - Update `OuijaBoard.test.tsx`, `OuijaBoard.dial.test.tsx`, `QuestionPicker.test.tsx` and `ChangeSummary` tests for the new markup. Keep the geometry property tests passing.
    - Add a test that the ChangeSummary diffs classifier finding ids (oom, probe, image, rollout, node-memory, deleted) and the verdict, and not LLM claim ids (Requirement 18.2).
    - Add a test that the board verdict word scales to fit for ROLLOUT, DELETED and UNKNOWN (Requirement 18.3, second half).
    - Add tests for `aria-busy` on summon and the single `aria-live` announcement.
    - _Requirements: 1.5, 9.1-9.11, 12.9-12.11, 18.2, 18.3_

  - [x] 5.7 Commit group 5
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): redraw ouija board and restyle question picker and change summary`. Do not push.

- [x] 6. Answer column: card, meter, facts, can't see, provenance, rules-only
  - [x] 6.1 Restyle `Parchment` as the answer card
    - Heading "The spirits answer". "Rules only" tag next to it in the Rules_Only_State. Paper_Card, answer text in IM Fell English, 20px padding, no text underline anywhere. Threads_Toggle labelled "Answer · a1" with `aria-pressed`, and the dark level pill from `answerView`.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 13.1_

  - [x] 6.2 Restyle `CertaintyMeter`
    - Three segments with labels (hypothesis dashed, probable, confirmed). Segment transition 300ms. Level carried as text.
    - _Requirements: 10.5, 10.12_

  - [x] 6.3 Restyle `ClaimRow` and `LevelBadge`
    - Citation chips such as `E001 "OOMKilled"` in JetBrains Mono on a mint tint. "SUPPORTING FACTS" rows, each a Paper_Card with a level pill (confirmed solid, probable outline, hypothesis italic), claim text and one id chip per evidence id per fact.
    - _Requirements: 10.6, 10.7, 10.8, 10.12_

  - [x] 6.4 Restyle `CannotSeeList`
    - Dashed box, decorative `aria-hidden` eye-off icon, title "The spirits can't see", bullets for the missing evidence of the displayed answer.
    - _Requirements: 10.9, 14.5_

  - [x] 6.5 Restyle `ProvenanceFooter` and the rules-only text
    - Show "quotes verified verbatim · certainty capped by rules · model <model> · pre-computed" with the model from `provenance`. In the Rules_Only_State set `CLASSIFIER_PROVENANCE_TEXT` to "no AI answer for this burn state". Synthesise no answer text. Update the one existing assertion of the old string.
    - _Requirements: 10.10, 10.11, 11.1, 11.2, 11.3_

  - [x] 6.6 Update answer tests and add regression tests
    - Update `Parchment.test.tsx`, `ClaimRow` tests, `CertaintyMeter.test.tsx` and `CannotSeeList` tests for the new markup.
    - Add a test that the answer card has no text underline, 20px padding, and shows the focus ring on keyboard focus only (Requirement 18.6), reading the computed CSS the way `clickThroughFixes.test.tsx` does.
    - Add a test that each evidence id chip appears once per supporting fact (Requirement 18.8).
    - Add an integration test against `public/data` for `dd7bede6`: burning E001 gives verdict ROLLOUT and loads the `without-E001` answer, and burning an id with no precomputed file shows the Rules_Only_State with "no AI answer for this burn state". Also test that a non-first chip shows the Rules_Only_State (Requirement 18.9, 11.4, 11.5, 12.12).
    - _Requirements: 1.5, 10.1-10.12, 11.1-11.5, 12.12, 18.6, 18.8, 18.9_

  - [x] 6.7 Commit group 6
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): restyle answer column and rules-only provenance`. Do not push.

- [x] 7. Interactions: claim selection, toggle, show full content, focus management
  - [x] 7.1 Selected and unselected claim styling
    - Selected claim quotes in the Parchment use `--mint-hl-bg`, `--mint-hl-fg` and an inset underline. Quotes of other claims use a faint mint tint. The selected headline gets a mint ring. Each cited card of the selected claim gets a mint glow ring.
    - _Requirements: 13.4, 13.5, 13.6, 16.12, 18.10_

  - [x] 7.2 Claim selection, Threads_Toggle and scroll
    - A click or Enter on a citation chip or a supporting-fact row selects that claim through the existing `claimSelection` code. The Threads_Toggle turns Threads and the cited glow on or off. Selecting a claim scrolls the first cited card into view, smoothly, or instantly under Reduced_Motion.
    - _Requirements: 13.1, 13.2, 13.3, 13.7, 16.11_

  - [x] 7.3 "Show full content" expansion
    - Expand in place with `aria-expanded="true"` and the label "Show less". Collapse reverses it.
    - _Requirements: 8.10_

  - [x] 7.4 Focus management in `IncidentPage`
    - After a burn commit, focus the "What changed" heading. After "Restore all", focus the first evidence card. Keep the existing route-change focus in `App.tsx` unchanged.
    - _Requirements: 12.7, 12.8, 14.6_

  - [x] 7.5 Update interaction tests
    - Update `IncidentPage.a11y.test.tsx` for any DOM-order change. Add tests: quote colours for selected and unselected claims, headline mint ring, `aria-pressed` on the toggle, `aria-expanded` and label change, scroll call (smooth and instant), focus targets after burn and restore, keyboard-only operation of chips and rows.
    - Add the Requirement 18.10 test that selected-claim quotes use `--mint-hl-bg` and `--mint-hl-fg` with an inset underline, unselected quotes use a faint mint tint, the selected headline has a mint ring, and no violet tint remains.
    - _Requirements: 8.10, 12.7, 12.8, 13.1-13.7, 14.6, 18.10_

  - [x] 7.6 Commit group 7
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): add claim selection, expansion and focus management`. Do not push.

- [x] 8. Threads
  - [x] 8.1 Route `threadPath` through the column gutters
    - Keep the signature `(claim, card, origin)`. Start at the answer card's left port and end at the cited card's right port, through the gutter midpoint, with the mint stroke and glow.
    - _Requirements: 13.8_

  - [x] 8.2 Draw end dots
    - Add a decorative `aria-hidden` mint `<circle>` at each card end. Do not change `ThreadOverlayProps`.
    - _Requirements: 13.8, 14.5_

  - [x] 8.3 Gutter-only layering, viewport skipping and per-frame recompute
    - Keep the overlay behind opaque panels, drawn only in gutters, skip off-viewport cards, and recompute on resize and scroll at most once per animation frame. Render no Threads below 1100px.
    - _Requirements: 13.9, 13.10, 7.3_

  - [x] 8.4 Write property test for thread anchoring
    - Create `src/components/ThreadOverlay.property.test.tsx`, at least 100 runs.
    - **Property 5: Thread paths always anchor to the claim's left edge and the card's right edge**
    - **Validates: Requirements 13.8**

  - [x] 8.5 Update thread tests and add the regression test
    - Update only the exact path-string assertion in `ThreadOverlay.test.tsx` to the routed path. Keep the viewport-skip, claim-not-found and compact-row cases as they are.
    - Add a test that Threads render behind opaque panels, only in the gutters, skip off-viewport cards and recompute on resize and scroll (Requirement 18.7).
    - _Requirements: 1.5, 13.8-13.10, 18.7_

  - [x] 8.6 Commit group 8
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): route threads through gutters and add end dots`. Do not push.

- [x] 9. Motion: ambient loops, cursor candle, burn sequence, restore
  - [x] 9.1 Add `AmbientFog.tsx` and `DustMotes.tsx` with tests
    - `AmbientFog`: two blurred `aria-hidden` layers using `drift-a` and `drift-b`. `DustMotes`: 14 `aria-hidden` motes, every fifth mint, staggered `animation-delay`. Both read `useReducedMotion()` and set `data-motion`. Mount both in `HomeScreen`. Test `aria-hidden`, count, mint rule and `data-motion`.
    - _Requirements: 15.5, 15.6, 14.5, 17.1_

  - [x] 9.2 Add `useHoverCapable` and the cursor candle
    - New file `src/hooks/useHoverCapable.ts` with a co-located test. In `HomeScreen`, one `requestAnimationFrame` writes `--mx` and `--my` to the light element. Use no React state per pointer move. Fade the light out on pointer leave with CSS. Disable it when `(hover: none)` or Reduced_Motion.
    - _Requirements: 15.1, 15.2, 15.3, 17.3_

  - [x] 9.3 Home loops: flame flicker, mini board teaser, toe tags, drawer tilt
    - Hero accent text-shadow flicker with stepped keyframes (about 180ms). Mini board planchette hops through the real verdict word of `dd7bede6` at 600ms per hop with `cubic-bezier(.3,.7,.3,1)` and 900ms per step, lights letters mint, fades the word in, rests, loops. Planchette sway ±6deg over 1.4s. Featured toe tag swings ±2.5deg every 2.2s. Drawer hover and focus: tag rotates to −1.5 times its resting angle in 500ms and returns over 2200ms, face lightens, border `#8C7B5E`.
    - _Requirements: 15.4, 15.7, 15.8, 15.9, 15.10_

  - [x] 9.4 Incident ambient pulses
    - Header amber glow pulse (opacity 0.55 to 1, 1.1s). Live dot mint ring pulse. Timeline dots amber pulse, with no pulse and an ember dot on burned events.
    - _Requirements: 16.1, 16.2, 16.3_

  - [x] 9.5 OuijaBoard spelling timings and candle
    - Hop the planchette letter by letter at 720ms per letter and light each letter mint. Fade in the word and "<level>, by <id>" 650ms after the last letter. Flicker the board candle light and wobble the planchette every 1.3s. Run on load, question change, summon, burn and restore.
    - _Requirements: 16.4, 16.5, 16.6_

  - [x] 9.6 Add `BurnFx.tsx` and the Burn_Sequence in `EvidenceBoard`
    - `BurnFx` (props `stage: 0 | 1 | 2 | 3`, `kind: "card" | "row"`, `aria-hidden`, `data-motion`) with `BURN_STAGE_MS = [0, 380, 760, 1100]`. Stage 0: ember ring, glow, rising sparks. Stage 380ms: opacity 0.55, lift −10px, rotate −1.5deg, ash overlay. Stage 760ms: collapse to max-height 0 and opacity 0. Commit at 1100ms. Compact rows: ember wash, slide 12px right and grey, collapse. Set `DISSOLVE_MS = 1100`. Keep `EvidenceBoardProps` and `EvidenceBoardHandle`. Under Reduced_Motion show no ghost and show the Gone row at once. Co-located `BurnFx.test.tsx`.
    - _Requirements: 12.1, 12.2, 12.5, 17.2, 17.3_

  - [x] 9.7 Burn commit, lock and restore flow
    - At commit: re-run the classifier, load the matching `without-<id>` answer or the Rules_Only_State, update tile, timeline, Gone list, counts and ChangeSummary, and respell the board. Slide "What changed" in over 300ms from translateY 8px with opacity. Start no second Burn_Sequence while one runs. Hide Threads instantly during a burn. "Restore all" returns all items at once, respells the board and redraws Threads after 3s. Do not change `challenge.ts` or `useIncidentState.ts`.
    - _Requirements: 12.3, 12.4, 12.6, 12.8, 12.13, 16.9, 16.10_

  - [x] 9.8 Thread draw timings
    - After load spelling ends (about 2.9s) draw each Thread with `stroke-dashoffset` 1400 to 0 over 900ms with `cubic-bezier(.4,0,.2,1)` and fade in end dots 600ms later. Redraw when the Threads_Toggle turns on or the Selected_Claim changes. Answer-card mint glow ring with a 400ms box-shadow transition while Threads are on.
    - _Requirements: 16.7, 16.8, 16.11_

  - [x] 9.9 Add `useDocumentHidden` and pause loops
    - New file `src/hooks/useDocumentHidden.ts`. In `App.tsx`, set `data-page-hidden` on the root div. In `theme.css`, pause all animations when it is `"true"`. Change nothing in data loading or routing.
    - _Requirements: 17.4_

  - [x] 9.10 Write property tests for pointer light and page visibility
    - `src/components/HomeScreen.pointerLight.property.test.tsx`, `src/hooks/useDocumentHidden.property.test.ts` (new files), at least 100 runs each.
    - **Property 6: The pointer light schedules at most one animation frame per batch of pointer moves and triggers no re-render**
    - **Property 7: The page-hidden attribute always reflects the latest visibility state**
    - **Validates: Requirements 15.1, 17.4**

  - [x] 9.11 Update motion tests
    - Update `EvidenceBoard` dissolve tests for 1100ms and the new stages. Update `OuijaBoard` spelling timing tests. Add a test that no `setInterval` exists in `src` motion code and that animated properties are limited to transform, opacity, filter and box-shadow, apart from the burn collapse (max-height).
    - Add `useHoverCapable.test.ts` and `useDocumentHidden.test.ts` (new files).
    - _Requirements: 1.5, 12.2, 16.4, 16.5, 17.1, 17.2, 17.4_

  - [x] 9.12 Commit group 9
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): add ambient motion, spelling timings and burn sequence`. Do not push.

- [x] 10. Mobile layouts (390px)
  - [x] 10.1 Move `IncidentPage` markup to the mobile DOM order
    - DOM order: header, verdict, timeline, ask, board, answer, evidence, gone. Keep the desktop columns with explicit grid placement and use no CSS `order`.
    - _Requirements: 7.2, 7.4_

  - [x] 10.2 Single-column layout below 1100px
    - One column, no intermediate layout, no Threads. No page-level horizontal scroll from 390px to 1440px.
    - _Requirements: 7.2, 7.3, 7.4, 7.6, 3.4_

  - [x] 10.3 Horizontal timeline at 390px
    - The TimelineStrip scrolls horizontally inside its own container.
    - _Requirements: 7.5_

  - [x] 10.4 Mobile home page
    - Follow `MorgueMobile.dc.html` below 1100px. At 390px show the Drawers as a horizontal scroll-snap row.
    - _Requirements: 5.9, 5.10_

  - [x] 10.5 Update layout tests
    - Update `IncidentPage.layout.test.ts` and `IncidentPage.a11y.test.tsx` for the new DOM order. Add tests: breakpoint at 1100px, no `order` property, no Threads rendered below 1100px, timeline overflow-x container, `scroll-snap-type` on the home row, no horizontal overflow rule on the page.
    - _Requirements: 1.5, 5.10, 7.2-7.6_

  - [x] 10.6 Commit group 10
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): add single-column mobile layouts`. Do not push.

- [x] 11. Reduced motion, accessibility pass and visual test update
  - [x] 11.1 Extend `reducedMotion.matrix.test.tsx`
    - One case for each item: cursor candle, flame flicker, fog, motes, mini board teaser, toe tags, breath, planchette spelling, threads, burn, restore all, answer-card glow with meter transitions. Each case has a CSS part (keyframe or transition exists and the global block covers it) and a render part (`data-motion="off"`, final state shown at once, no loop, no pointer tracking). Move the `.btn--primary` `sweep` case out, since `sweep` is gone.
    - _Requirements: 17.3, 17.5_

  - [x] 11.2 Close accessibility gaps in components and CSS
    - Every Control has the `hit` class or a 44px target. Amber `:focus-visible` ring on keyboard only. Every decorative layer `aria-hidden`. No texture on Controls. No state shown by colour alone. One `h1` per page. Finish migrating any remaining old token references to the new names and remove leftover aliases.
    - _Requirements: 14.1-14.9, 2.7_

  - [x] 11.3 Update `a11y.css.test.ts`
    - Extend `hitClasses` for new and renamed classes. Add cases: `aria-hidden="true"` in `AmbientFog.tsx`, `DustMotes.tsx` and `BurnFx.tsx`, no radial or conic `background-image` on Control classes, the `[data-page-hidden="true"]` pause rule exists, hover rules (6% brighten, amber links).
    - _Requirements: 14.1, 14.5, 14.7, 14.9, 17.4_

  - [x] 11.4 Final sweep of the remaining Visual_Tests
    - Update the leftover assertions in `*.redesign.test.tsx`, the styling checks in `clickThroughFixes.test.tsx` and `tokens.test.ts` that still name old tokens or classes. Run the no-violet and no-old-token sweep over all of `src`. Change no assertion that is not about tokens, markup, class names or layout.
    - Confirm with `git diff --stat` that no file under `packages/*`, `public/data/*`, `src/domain/*.test.ts` or `src/hooks/*.test.ts` that existed before this spec was edited.
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7, 2.8_

  - [x] 11.5 Commit group 11
    - Run touched tests. Stage by name.
    - Commit: `feat(morgue): finish reduced-motion matrix and accessibility pass`. Do not push.

- [x] 12. Final verification
  - Run `pnpm -r test`, then `pnpm --filter morgue build`. Run each once with a long timeout and no watch mode.
  - If a command fails, report each failure with the failing test names and the relevant output. Do not skip, `.skip`, delete or loosen a test to get a pass, and do not report the work as complete.
  - If both pass, report the test counts and the build result.
  - _Requirements: 20.2, 20.3, 1.3, 1.4, 19.1, 19.2_

## Notes

- Requirement 18.1-18.11 are the "truthfulness fixes 1-11". Their tests sit in these groups: 18.1 in 3.8, 18.2 in 5.6, 18.3 in 2.8 and 5.6, 18.4 and 18.5 in 4.6, 18.6, 18.8 and 18.9 in 6.6, 18.7 in 8.5, 18.10 in 1.4 and 7.5, 18.11 in 3.1, 3.2 and 3.8.
- The design proposed adding a third parameter to `verdictLine` and changing its separator, which would force edits to `verdictClaim.test.ts` in `src/domain`. Because Behaviour_Tests must stay unchanged, this plan puts the new wording in the new `verdictLabel.ts` and leaves `verdictLine` as it is. The VerdictTile and the board summary call the new functions.
- `previewSample.ts` stays in place and becomes unused by `PreviewCard`.
- The design treats `buildLayout` as unchanged but also redraws the alphabet as two arched rows. Task 5.2 keeps exported names and props and allows only visual assertions to change.
- Test sub-tasks are not marked optional, because the user asked for these tests and for no skipped tests.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "1.4"] },
    { "id": 2, "tasks": ["1.5"] },
    { "id": 3, "tasks": ["2.1", "2.3", "2.4"] },
    { "id": 4, "tasks": ["2.2", "2.5", "2.6", "2.7"] },
    { "id": 5, "tasks": ["2.8"] },
    { "id": 6, "tasks": ["2.9"] },
    { "id": 7, "tasks": ["3.1", "3.3", "3.5"] },
    { "id": 8, "tasks": ["3.2", "3.4", "3.6"] },
    { "id": 9, "tasks": ["3.7"] },
    { "id": 10, "tasks": ["3.8"] },
    { "id": 11, "tasks": ["3.9"] },
    { "id": 12, "tasks": ["4.1", "4.2", "4.5"] },
    { "id": 13, "tasks": ["4.3", "4.4"] },
    { "id": 14, "tasks": ["4.6"] },
    { "id": 15, "tasks": ["4.7"] },
    { "id": 16, "tasks": ["5.1", "5.2", "5.5"] },
    { "id": 17, "tasks": ["5.3"] },
    { "id": 18, "tasks": ["5.4"] },
    { "id": 19, "tasks": ["5.6"] },
    { "id": 20, "tasks": ["5.7"] },
    { "id": 21, "tasks": ["6.1", "6.2", "6.3", "6.4", "6.5"] },
    { "id": 22, "tasks": ["6.6"] },
    { "id": 23, "tasks": ["6.7"] },
    { "id": 24, "tasks": ["7.1", "7.3"] },
    { "id": 25, "tasks": ["7.2"] },
    { "id": 26, "tasks": ["7.4"] },
    { "id": 27, "tasks": ["7.5"] },
    { "id": 28, "tasks": ["7.6"] },
    { "id": 29, "tasks": ["8.1"] },
    { "id": 30, "tasks": ["8.2"] },
    { "id": 31, "tasks": ["8.3"] },
    { "id": 32, "tasks": ["8.4", "8.5"] },
    { "id": 33, "tasks": ["8.6"] },
    { "id": 34, "tasks": ["9.1", "9.4", "9.5", "9.6", "9.9"] },
    { "id": 35, "tasks": ["9.2", "9.8"] },
    { "id": 36, "tasks": ["9.3", "9.7"] },
    { "id": 37, "tasks": ["9.10", "9.11"] },
    { "id": 38, "tasks": ["9.12"] },
    { "id": 39, "tasks": ["10.1", "10.4"] },
    { "id": 40, "tasks": ["10.2", "10.3"] },
    { "id": 41, "tasks": ["10.5"] },
    { "id": 42, "tasks": ["10.6"] },
    { "id": 43, "tasks": ["11.2"] },
    { "id": 44, "tasks": ["11.1", "11.3", "11.4"] },
    { "id": 45, "tasks": ["11.5"] },
    { "id": 46, "tasks": ["12"] }
  ]
}
```
