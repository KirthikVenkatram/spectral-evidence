# Requirements Document

## Introduction

This spec restyles `apps/morgue` to match `docs/mockup-v2` (the "Séance" look). It is a restyle, layout, interaction and motion change. Data flow, domain logic and everything in `packages/*` stay as they are.

The `.dc.html` files are design references. The app copies their colours, type, spacing, shapes and timings, and does not copy their markup or inline styles. The mockup data is partly invented, so every pod name, count, verdict, quote, timestamp and teaser line shown in the app comes from the real bundles, classifier findings and precomputed answers, as listed in "Where the mockup's data is fake" in `docs/mockup-v2/README.md`.

The signature feature is the Evidence Challenge: the user burns an evidence item, asks again, and the answer becomes less certain or the board says "THE SPIRITS ARE SILENT". Every requirement here keeps that feature working.

### Decisions (confirmed during clarification)

- New presentational components go in `apps/morgue/src/components`, each with a co-located test.
- Below 1100px there is one single-column mobile layout, in this order: header, verdict, timeline, ask, board, answer, evidence, gone. It has no threads and there is no intermediate layout.
- At 390px the layout is the same single column, with a horizontally scrolling timeline and scroll-snap home drawers.
- Costume goes on surfaces only (paper, wood, wax, fog, toe tags). Controls (buttons, tabs, chips, inputs) stay plain and modern.

### Out of scope

Changes to `packages/*`, to `src/domain/*` and `src/hooks/*` behaviour, to the data flow, to precomputed files in `public/data/*`, new runtime dependencies, any backend, LLM call or paid service, and reading `.env` files.

## Glossary

- **Morgue_App**: The React application in `apps/morgue`.
- **Mockup_V2**: The files in `docs/mockup-v2/` (README, `shot-*.jpg`, `Seance`, `Morgue`, `MorgueMobile`, `Board`, `BoardStates`, `BurnPaper`, `SeanceBurned`, `SeanceRulesOnly`, `SeanceMobile` `.dc.html`).
- **Token_Sheet**: `apps/morgue/src/styles/tokens.css`.
- **Motion_Sheet**: `apps/morgue/src/styles/motion.css`.
- **Surface**: A non-interactive visual region: page background, panel, paper card, wood board, wax, fog, toe tag.
- **Control**: A button, tab, chip, input or link the user operates.
- **Paper_Card**: A Surface with paper background and ink text (evidence card, answer card, supporting-fact row, toe tag, preview answer card).
- **Home_Page**: Route `#/`. Components: HomeHeader, HomeScreen, PreviewCard, Drawer, compact OuijaBoard.
- **Incident_Page**: Route `#/incident/<bundleId>`. Components: IncidentHeader, VerdictTile, TimelineStrip, FilterControl, EvidenceCard, Parchment, EvidenceBoard, EmptyGrave, QuestionPicker, OuijaBoard, ChangeSummary, ClaimRow, LevelBadge, CertaintyMeter, CannotSeeList, ProvenanceFooter, ThreadOverlay.
- **Drawer**: One case entry on the Home_Page, one per bundle in `public/data/bundles/index.json`.
- **Featured_Case**: Bundle `grimstone-payments-worker`, id prefix `dd7bede6`, selected by `pickGrimstone`.
- **Teaser_Line**: A line "Burn <id> → <VERDICT> · <level>" on the Home_Page preview.
- **Board**: The ouija board SVG drawn by OuijaBoard.
- **Board_State**: One of waiting, spelling, answered or silent.
- **Spelling**: The planchette hopping letter by letter through the verdict word.
- **Burn**: Removal of one evidence item from the working bundle, through the existing challenge domain code.
- **Burn_Sequence**: The 1100 ms paper-to-ash animation and commit of `BurnPaper.dc.html` and the `burn()` flow of `Seance.dc.html`.
- **Gone_List**: The "Gone n" section listing burned items first, then missing items.
- **Precomputed_Answer**: An answer file in `public/data/` listed in `public/data/index.json`.
- **Rules_Only_State**: The answer state for a question or burn state with no Precomputed_Answer. It shows the classifier verdict, its cited evidence, and "no AI answer for this burn state".
- **Selected_Claim**: The claim chosen by clicking a citation chip or supporting-fact row.
- **Threads_Toggle**: The "Answer · a1" button on the answer card.
- **Thread**: A mint line from the answer card's left port to a cited card's right port.
- **Desktop_Layout**: Viewport 1100px or wider.
- **Mobile_Layout**: Viewport narrower than 1100px.
- **Reduced_Motion**: The preference `prefers-reduced-motion: reduce`.
- **Visual_Test**: `*.redesign.test.tsx`, `tokens.test.ts`, `IncidentPage.layout.test.ts`, `a11y.css.test.ts`, and the styling checks in `clickThroughFixes.test.tsx`.
- **Behaviour_Test**: Any test in `src/domain` or `src/hooks`.

## Requirements

### Requirement 1: Scope and non-regression

**User Story:** As a maintainer, I want the restyle to change presentation only, so that the Evidence Challenge and domain logic keep their behaviour.

#### Acceptance Criteria

1. THE Morgue_App SHALL keep every existing component, hook and domain module, and SHALL keep the names of all exported functions.
2. THE Morgue_App SHALL add a new presentational component only for a Mockup_V2 block that has no existing component, in `apps/morgue/src/components` with a co-located test file.
3. THE restyle SHALL leave every file in `packages/*` unchanged.
4. THE restyle SHALL leave every Behaviour_Test unchanged and passing.
5. WHERE a test is a Visual_Test, THE restyle SHALL change only the assertions that cover the new tokens, markup, class names or layout.
6. THE restyle SHALL leave every test that is neither a Behaviour_Test nor a Visual_Test unchanged.
7. THE Morgue_App SHALL add no runtime dependency to any `package.json`.
8. THE restyle SHALL read no `.env` file other than `.env.example`, and SHALL write no secret-shaped literal in any source, test, fixture or document.

### Requirement 2: Design tokens

**User Story:** As a user, I want one consistent Séance look, so that the app reads as one product.

#### Acceptance Criteria

1. THE Token_Sheet SHALL define `--bg` `#0B0908` with a top radial `#22170F` and an edge vignette, `--panel` `#17110D` to `#120D0A`, and `--line` `#2A211A`.
2. THE Token_Sheet SHALL define `--bone` `#E9DFC9`, `--bone-hi` `#F1E8D4` and `--muted` `#B8AC95` for text on dark Surfaces.
3. THE Token_Sheet SHALL define `--paper` `#E8DCC0` with radial `#EFE4CB` to `#DCC9A3`, `--tag` `#D9C9A3` and `--ink` `#2A1F17` for Paper_Cards.
4. THE Token_Sheet SHALL define `--amber` `#F2B35A` for the next thing to click: the primary call to action, the selected chip and the focus ring.
5. THE Token_Sheet SHALL define `--mint` `#9FF2CF`, `--mint-hl-bg` `#CDEBD9`, `--mint-hl-fg` `#143A2A` and `--mint-line` `#2F6B50` for spirits: threads, cited glow and quoted spans.
6. THE Token_Sheet SHALL define `--ember` `#FF6A4D` and `--ember-ink` `#8E1F19` for burning, the verdict and the Burn buttons.
7. THE Morgue_App SHALL reference colours by these token names in component styles.
8. THE Morgue_App SHALL use no violet colour in any style.

### Requirement 3: Fonts and background

**User Story:** As a user, I want the type and background of the mockup, with a usable page if the web fonts fail.

#### Acceptance Criteria

1. THE Morgue_App SHALL load Cinzel, IM Fell English, Inter and JetBrains Mono from Google Fonts with `display=swap` in `apps/morgue/index.html`.
2. THE Token_Sheet SHALL define a system fallback stack for each of the four font families.
3. THE Morgue_App SHALL set small-caps labels in Cinzel, headings and answer text in IM Fell English, UI text in Inter, and ids, quotes and evidence content in JetBrains Mono.
4. IF a web font fails to load, THEN THE Morgue_App SHALL render all text in the fallback stacks with no hidden text and no horizontal page scroll from 390px to 1440px.
5. THE Morgue_App SHALL render the Mockup_V2 warm radial background with an edge vignette on every page.
6. THE Morgue_App SHALL stop rendering the Aurora component and SHALL keep the Aurora files in the repository.

### Requirement 4: Truthful data on the Home_Page

**User Story:** As an SRE, I want every drawer and teaser to show real data, so that nothing on the home page is invented.

#### Acceptance Criteria

1. THE Home_Page SHALL render exactly one Drawer per bundle in `public/data/bundles/index.json`: probe-ghost, image-ghost, oom-ghost, grimstone-deleted-pod and grimstone-payments-worker.
2. THE Drawer SHALL show "CASE 00n" with a handle bar, and a hanging toe tag with a hole, a red verdict stamp, the pod name in JetBrains Mono, "namespace · trigger", an "evidence n/total" bar computed by `caseStats`, and the collected time, all from the bundle and the classifier.
3. THE Morgue_App SHALL contain no hard-coded pod name, count, verdict, quote, timestamp or teaser line in `src`.
4. THE Home_Page SHALL show the "The morgue" heading with the text "n cases · pick a drawer", where n equals the number of Drawers.
5. THE Home_Page SHALL mark the Drawer of the Featured_Case with an amber border and the label "Featured · the Grimstone case".
6. THE Home_Page SHALL compute each Teaser_Line from `public/data/index.json`: for each precomputed burn variant of bundle `dd7bede6` whose verdict differs from the full-variant verdict, and for E007, THE Home_Page SHALL show "Burn <id> → <VERDICT> · <level>".
7. THE Home_Page preview SHALL show a compact mini board, a paper answer card and the Teaser_Lines, all from bundle `dd7bede6`, under the heading "DRAWER 005" derived from the Featured_Case position and the bundle namespace.

### Requirement 5: Home_Page layout and navigation

**User Story:** As an SRE, I want a clear home page with an obvious first action.

#### Acceptance Criteria

1. THE HomeHeader SHALL show the logo (wax drop with mint eye) with the text "Spectral Evidence", the anchors "How it works" and "Cases", and a GitHub button.
2. THE HomeScreen SHALL show the eyebrow pill "KUBERNETES INCIDENT FORENSICS · KIROWEEN 2026", the headline "No spectral evidence." followed by the italic amber line "Only what the pod left behind.", and the body copy of Mockup_V2.
3. THE HomeScreen SHALL show an amber button "Open the Grimstone case" with a candle icon and an outline button "Browse cases".
4. WHEN the user activates "Open the Grimstone case", THE Morgue_App SHALL open the Incident_Page of bundle `dd7bede6`.
5. WHEN the user activates "Browse cases", THE Home_Page SHALL scroll to the morgue section.
6. WHEN the user activates a Drawer with Enter or click, THE Morgue_App SHALL open the Incident_Page of that bundle.
7. THE HomeScreen SHALL show a "How it works" section with three framed panels "I · 01 Capture", "II · 02 Classify" and "III · 03 Interrogate", each with a line icon, and a footer with three lines.
8. WHILE the viewport is 1100px or wider, THE Home_Page SHALL follow `Morgue.dc.html`.
9. WHILE the viewport is narrower than 1100px, THE Home_Page SHALL follow `MorgueMobile.dc.html`.
10. WHILE the viewport is 390px wide, THE Home_Page SHALL show the Drawers as a horizontal scroll-snap row.

### Requirement 6: Incident header, verdict and timeline

**User Story:** As an SRE, I want to see which case this is, what the rules concluded and what happened when.

#### Acceptance Criteria

1. THE IncidentHeader SHALL show a breadcrumb of the logo, "Cases" and the pod name in JetBrains Mono.
2. THE IncidentHeader SHALL show a pill "rules running in your browser" with a mint live dot.
3. WHILE no evidence item is burned, THE IncidentHeader SHALL show the "Restore all" button disabled and dimmed.
4. WHILE at least one evidence item is burned, THE IncidentHeader SHALL show the "Restore all" button enabled with an amber outline.
5. THE IncidentHeader SHALL show the eyebrow "CASE 00n · NAMESPACE · CONTEXT" and an h1 with the pod name in JetBrains Mono followed by the italic amber text "died at HH:MM", where the time comes from `incidentTime`.
6. THE IncidentHeader SHALL show three toe-tag chips: the bundle trigger in ember ink, "n evidence · m missing", and "n secrets redacted", all computed from the bundle by `caseStats`.
7. THE VerdictTile SHALL show a double ember border, the heading "RULES VERDICT", the classifier verdict in Cinzel ember, and "<level> · <id>" underneath, from `liveVerdict` and `verdictClaim`.
8. THE VerdictTile SHALL take its verdict, level and evidence id from the classifier and SHALL take nothing from an LLM claim.
9. IF the verdict comes from the trigger alone and the rule cites no evidence, THEN THE VerdictTile SHALL read "<VERDICT> · from trigger <trigger>", for example "DELETED · from trigger pod_deleted", and SHALL NOT read "no claim supported".
10. WHERE the verdict comes from the trigger alone, THE OuijaBoard summary line SHALL use the same wording as the VerdictTile.
11. THE TimelineStrip SHALL show up to 4 key events (rollout, scale, kill, restart), each with "time · evidence id" and a label, derived from real evidence timestamps by `timelineEvents`.
12. IF the bundle has fewer than 4 timeline-worthy events, THEN THE TimelineStrip SHALL show only those events with no placeholder.
13. WHILE an evidence item is burned, THE TimelineStrip SHALL show the event of that item with struck-through label text, a dashed ember rule, an ember dot and a "burned" tag.

### Requirement 7: Incident layout

**User Story:** As an SRE, I want the page arranged so that the next action is obvious on any width.

#### Acceptance Criteria

1. WHILE the viewport is 1100px or wider, THE Incident_Page SHALL show three columns in this order: Evidence, "Ask the spirits", "The spirits answer".
2. WHILE the viewport is narrower than 1100px, THE Incident_Page SHALL show one column in this order: header, verdict, timeline, ask, board, answer, evidence, gone.
3. WHILE the viewport is narrower than 1100px, THE Incident_Page SHALL render no Threads.
4. THE Incident_Page SHALL use no layout other than the Desktop_Layout and the Mobile_Layout.
5. WHILE the viewport is 390px wide, THE TimelineStrip SHALL scroll horizontally inside its own container.
6. WHILE the viewport is between 390px and 1440px wide, THE Incident_Page SHALL cause no horizontal scroll of the page.

### Requirement 8: Evidence column

**User Story:** As an SRE, I want evidence shown as case-file paper with the quoted words highlighted.

#### Acceptance Criteria

1. THE Incident_Page SHALL show the column heading "Evidence" with the text "what the pod left behind".
2. THE FilterControl SHALL show the tabs All, Cited and Missing with counts, and each tab SHALL expose `aria-pressed`.
3. WHEN the user selects the All tab, THE Incident_Page SHALL show cited cards, not-cited rows and the Gone_List.
4. WHEN the user selects the Cited tab, THE Incident_Page SHALL show cited cards only.
5. WHEN the user selects the Missing tab, THE Incident_Page SHALL show the Gone_List only.
6. THE EvidenceCard SHALL render each cited evidence item as a Paper_Card with a red pin, the id, a kind tag, and "cited · a1 a3" listing the claims that cite the item.
7. THE EvidenceCard SHALL show an excerpt of the content in a dashed inset box, made of the quote lines ±1 with "…" between gaps (`excerptFor`).
8. THE Parchment SHALL highlight each Cited_Quote at the exact position found by `quoteMark` in the evidence content.
9. THE EvidenceCard SHALL show a "Show full content" button and a "Burn and ask again" button styled as an ember outline, where the Burn button accessible name contains the evidence id.
10. WHEN the user activates "Show full content", THE EvidenceCard SHALL expand in place with `aria-expanded` true and change the label to "Show less".
11. THE EvidenceBoard SHALL render each not-cited item as a compact row under the label "NOT CITED", with the id, a one-line summary from `evidenceSummary`, a kind tag and an ember "Burn" button whose accessible name contains the id.
12. THE EvidenceBoard SHALL show no compact row whose summary is a lone "{".
13. THE EmptyGrave SHALL show "Gone n", listing burned items first with an ember border, the text "burned by you · ask again to see what changes" and a "burned" tag, and then missing items with a dashed border, a struck id, the reason and a "missing" tag.
14. WHEN the user hovers a compact row, THE EvidenceBoard SHALL show a faint warm background.

### Requirement 9: Ask the spirits and the Board

**User Story:** As a user, I want to pick a question and watch the board spell the verdict.

#### Acceptance Criteria

1. THE QuestionPicker SHALL show a question field and chips from `presetQuestions`, with the precomputed question of the bundle as the first chip and the selected chip outlined in amber.
2. WHEN the user selects a chip with click or Enter, THE Incident_Page SHALL respell the Board and switch the answer column to the answer for that question, or to the Rules_Only_State when no Precomputed_Answer exists.
3. THE OuijaBoard SHALL draw in SVG a wood board with grain, sun and moon glyphs, YES and NO, a two-row arched alphabet, digits 1 to 0, GOOD BYE and a brass planchette with a lens.
4. THE OuijaBoard SHALL render the waiting, spelling, answered and silent Board_States as in `BoardStates.dc.html`.
5. WHILE the Board_State is answered, THE OuijaBoard SHALL show the spelled verdict word in glowing mint Cinzel and "<level>, by <id>" in italics underneath.
6. WHILE the Board_State is silent, THE OuijaBoard SHALL light GOOD BYE and show no verdict word.
7. THE OuijaBoard SHALL scale the font size of long words (ROLLOUT, DELETED, UNKNOWN) with `dialFontSize` so that the word fits inside the board.
8. THE Incident_Page SHALL show an amber full-width button "Summon the answer" with a candle icon.
9. WHEN the user activates "Summon the answer", THE OuijaBoard SHALL respell the verdict word for the current question and burn state.
10. WHILE the OuijaBoard is spelling, THE "Summon the answer" button SHALL be disabled and `aria-busy` true.
11. THE OuijaBoard SHALL announce the spelled word once through an `aria-live="polite"` region and SHALL NOT announce it letter by letter.

### Requirement 10: Answer column

**User Story:** As an SRE, I want to see how certain each claim is, where it comes from and what the spirits cannot see.

#### Acceptance Criteria

1. THE Incident_Page SHALL show the heading "The spirits answer".
2. WHILE the answer is the Rules_Only_State, THE Incident_Page SHALL show a "Rules only" tag next to the heading.
3. THE answer card SHALL be a Paper_Card with the answer text in IM Fell English, 20px padding and no underline on any text.
4. THE answer card SHALL show the Threads_Toggle labelled "Answer · a1" and a dark level pill, from `answerView`, LevelBadge and ClaimRow.
5. THE CertaintyMeter SHALL show three segments (hypothesis dashed, probable, confirmed) with labels, and the segments SHALL transition over 300ms on a level change.
6. THE answer card SHALL show citation chips such as `E001 "OOMKilled"` in JetBrains Mono on a mint tint.
7. THE Incident_Page SHALL show the label "SUPPORTING FACTS" with one ClaimRow per supporting claim: a level pill (confirmed solid, probable outline, hypothesis italic), the claim text and an id chip.
8. THE ClaimRow SHALL show each evidence id chip once per supporting fact.
9. THE CannotSeeList SHALL show a dashed box with an eye-off icon, the title "The spirits can't see" and bullets for the missing evidence of the displayed answer.
10. THE ProvenanceFooter SHALL show "quotes verified verbatim · certainty capped by rules · model <model> · pre-computed", where <model> comes from the answer `provenance`.
11. WHILE the answer is the Rules_Only_State, THE ProvenanceFooter SHALL show "no AI answer for this burn state".
12. THE level pill SHALL carry the level as text, so that no information is shown by colour alone.

### Requirement 11: Rules_Only_State

**User Story:** As an SRE, I want a clear statement when no AI answer exists, with no invented text.

#### Acceptance Criteria

1. IF a question or burn state has no Precomputed_Answer, THEN THE Incident_Page SHALL show the Rules_Only_State: the classifier verdict, its cited evidence and "no AI answer for this burn state".
2. WHILE the answer is the Rules_Only_State, THE Incident_Page SHALL show answer text only from classifier findings.
3. THE Morgue_App SHALL synthesise no answer text.
4. WHEN the user burns an evidence id for which no `without-<id>` Precomputed_Answer exists, THE Incident_Page SHALL show the Rules_Only_State.
5. WHEN the user selects a chip other than the first chip, THE Incident_Page SHALL show the Rules_Only_State.

### Requirement 12: Burn and Restore

**User Story:** As an SRE, I want to burn evidence and see exactly what changed.

#### Acceptance Criteria

1. WHEN the user activates a Burn button, THE Incident_Page SHALL run the Burn_Sequence on that card or row.
2. THE Burn_Sequence SHALL take these steps: at 0 ms an ember ring and glow with sparks rising from the bottom edge; at 380 ms the card greys to opacity 0.55, lifts −10px, rotates −1.5deg, with an ash overlay and sparks above; at 760 ms the card collapses to max-height 0 and opacity 0; at 1100 ms the commit.
3. WHEN the Burn_Sequence commits at 1100 ms, THE Incident_Page SHALL re-run the classifier, load the matching `without-<id>` answer if the file exists (else the Rules_Only_State), and update the verdict tile, the timeline, the Gone_List, the filter counts and the ChangeSummary, and respell the Board.
4. WHEN the Burn_Sequence commits, THE Incident_Page SHALL show the burned item in the Gone_List with an ember tag, and SHALL show the "What changed" panel sliding in over 300ms from translateY 8px to 0 with opacity.
5. THE Burn_Sequence for a compact row SHALL show an ember wash, then slide the row 12px right and grey it, then collapse the row.
6. WHILE a Burn_Sequence runs, THE Incident_Page SHALL start no other Burn_Sequence.
7. WHEN the Burn_Sequence commits, THE Incident_Page SHALL move focus to the "What changed" panel heading.
8. WHEN the user activates "Restore all", THE Incident_Page SHALL return all burned items at once, respell the Board, redraw the Threads after 3 s, and move focus to the first evidence card.
9. THE ChangeSummary SHALL show the title "What changed", "<id> burned" in ember, and mono rows "status: collected → gone" and "verdict: A → B" (or "verdict: A (unchanged)").
10. THE ChangeSummary SHALL diff the classifier finding ids (oom, probe, image, rollout, node-memory, deleted) and the verdict, and SHALL NOT diff LLM claim ids.
11. THE ChangeSummary SHALL show the line "Burn another card, ask a different question, or Restore all", with "Restore all" as a link.
12. WHEN the user burns E001 on bundle `dd7bede6`, THE Incident_Page SHALL show the verdict ROLLOUT and the `without-E001` answer.
13. THE Morgue_App SHALL keep the Evidence Challenge behaviour of `challenge.ts` unchanged, so that a burn never raises certainty.

### Requirement 13: Claim selection and Threads

**User Story:** As an SRE, I want to see which evidence supports each claim.

#### Acceptance Criteria

1. THE Threads_Toggle SHALL expose `aria-pressed`.
2. WHEN the user activates the Threads_Toggle, THE Incident_Page SHALL turn the Threads and the cited glow on or off.
3. WHEN the user activates a citation chip or a supporting-fact row, THE Incident_Page SHALL select that claim.
4. WHILE a claim is selected, THE Parchment SHALL highlight the quotes of that claim with `--mint-hl-bg` and `--mint-hl-fg` and an inset underline.
5. WHILE a claim is selected, THE Parchment SHALL show quotes of the other claims with a faint mint tint.
6. WHILE a claim is selected, THE Incident_Page SHALL show a mint ring on the selected headline and a mint glow ring on each cited card of that claim, and SHALL draw Threads to those cards.
7. WHEN the user selects a claim, THE Incident_Page SHALL scroll the first cited card into view, smoothly, or instantly under Reduced_Motion.
8. THE ThreadOverlay SHALL draw each Thread from the left port of the answer card to the right port of the cited card, routed through the column gutters.
9. THE ThreadOverlay SHALL render behind opaque panels, SHALL draw only in the gutters and SHALL skip cards outside the viewport.
10. WHEN the window resizes or scrolls, THE ThreadOverlay SHALL recompute Threads at most once per animation frame.

### Requirement 14: Accessibility

**User Story:** As a keyboard or assistive-technology user, I want plain controls and visible focus.

#### Acceptance Criteria

1. THE Morgue_App SHALL give every Control a target of at least 44px by 44px.
2. WHEN a Control receives keyboard focus, THE Morgue_App SHALL show an amber focus ring through `:focus-visible`, and SHALL show no ring on pointer focus.
3. THE Morgue_App SHALL render all text with a contrast ratio of at least 4.5:1 against its background on dark and paper Surfaces.
4. THE Morgue_App SHALL show no information by colour alone: states carry text, an icon or a shape in addition to colour.
5. THE Morgue_App SHALL mark every decorative layer (fog, motes, candle light, grain, glyphs, thread dots) `aria-hidden`.
6. THE Morgue_App SHALL make every interaction in this spec operable by keyboard alone.
7. THE Morgue_App SHALL render Controls in a plain, modern style with no paper, wood or wax texture.
8. THE Morgue_App SHALL expose one h1 per page.
9. WHEN a Control is hovered, THE Morgue_App SHALL lighten buttons by 6%, turn links amber, and show the pointer cursor on Controls only.

### Requirement 15: Home motion

**User Story:** As a user, I want a living home page that stays out of the way.

#### Acceptance Criteria

1. WHILE the pointer is over the hero, THE HomeScreen SHALL show an amber radial light, `radial-gradient(circle 380px at var(--mx) var(--my))`, with alpha between 0.07 and 0.11, written to CSS custom properties inside one `requestAnimationFrame`, with no React state per pointer move.
2. WHEN the pointer leaves the hero, THE HomeScreen SHALL fade the cursor light out.
3. WHILE the device reports `(hover: none)`, THE HomeScreen SHALL disable the cursor light.
4. THE HomeScreen SHALL flicker the text-shadow of the italic amber hero line irregularly with stepped keyframes at about 180ms per step.
5. THE HomeScreen SHALL show two blurred fog layers that drift ±6 to 8% horizontally and fade between opacity 0.7 and 1 over 9s ease-in-out, in opposite directions.
6. THE HomeScreen SHALL show 14 dust motes, every fifth mint, drifting upward 40 to 85px and fading over 9s, staggered.
7. THE mini board teaser SHALL hop the planchette to each letter of the real verdict word of bundle `dd7bede6`, 600ms per hop with `cubic-bezier(.3,.7,.3,1)` and 900ms per step, glow each letter mint as spelled, fade the word in, rest, and loop.
8. THE mini board planchette SHALL sway ±6deg over 1.4s.
9. THE featured toe tag SHALL swing ±2.5deg every 2.2s.
10. WHEN a Drawer is hovered or focused, THE Drawer SHALL rotate its tag to −1.5 times its resting angle in 500ms, return over 2200ms, lighten the drawer face and set the border to `#8C7B5E`.

### Requirement 16: Incident motion

**User Story:** As a user, I want the incident page to feel alive, with motion that explains what changed.

#### Acceptance Criteria

1. THE IncidentHeader SHALL pulse a soft amber glow behind the header between opacity 0.55 and 1 every 1.1s.
2. THE live dot SHALL pulse a mint ring, and timeline dots SHALL pulse an amber glow.
3. WHILE a timeline event is burned, THE TimelineStrip SHALL show its dot in ember with no pulse.
4. WHEN the page loads, WHEN the question changes, WHEN the user summons the answer, and after every burn and restore, THE OuijaBoard SHALL hop the planchette letter by letter through the real verdict word at 720ms per letter and light each letter mint.
5. WHEN the last letter is lit and 650ms have passed, THE OuijaBoard SHALL fade in the word and the "<level>, by <id>" line.
6. THE OuijaBoard SHALL flicker the board candle light and wobble the planchette every 1.3s.
7. WHEN spelling ends after load (about 2.9s after load), THE ThreadOverlay SHALL draw each Thread with `stroke-dashoffset` from 1400 to 0 over 900ms with `cubic-bezier(.4,0,.2,1)`, and SHALL fade in the end dots 600ms later.
8. WHEN the Threads_Toggle turns on or the Selected_Claim changes, THE ThreadOverlay SHALL redraw the Threads.
9. WHILE a Burn_Sequence runs, THE ThreadOverlay SHALL hide the Threads instantly.
10. WHEN "Restore all" completes, THE ThreadOverlay SHALL redraw the Threads after 3s.
11. WHILE the Threads are on, THE answer card SHALL show a mint glow ring with a 400ms box-shadow transition.
12. WHILE a claim is selected, THE cited cards SHALL show a mint glow ring.

### Requirement 17: Motion implementation rules

**User Story:** As a maintainer, I want motion that is cheap, pausable and fully switched off for users who ask.

#### Acceptance Criteria

1. THE Motion_Sheet SHALL define every ambient loop as a pure CSS `@keyframes` animation, with no `setInterval` and no per-tick `setState`.
2. THE Morgue_App SHALL animate only transform, opacity, filter and box-shadow, with the Burn_Sequence collapse (max-height) as the only exception.
3. WHILE Reduced_Motion is set, THE Morgue_App SHALL show the final state of every animation in Requirements 15 and 16, run no loops and track no pointer.
4. WHILE `document.hidden` is true, THE Morgue_App SHALL pause every ambient loop.
5. THE `reducedMotion.matrix.test.tsx` SHALL contain one case for each motion item in Requirements 15 and 16: cursor candle, flame flicker, fog, motes, mini board teaser, toe tags, breath, planchette spelling, threads, burn, restore all, and answer-card glow with meter transitions.

### Requirement 18: Truthfulness and fix regression tests

**User Story:** As a maintainer, I want the earlier fixes pinned by tests.

#### Acceptance Criteria

1. THE restyle SHALL include a test that the VerdictTile shows the classifier verdict, level and evidence id and never an LLM claim.
2. THE restyle SHALL include a test that the ChangeSummary diffs classifier finding ids and the verdict.
3. THE restyle SHALL include a test that the Featured_Case is `dd7bede6` and that the board verdict word scales to fit.
4. THE restyle SHALL include a test that cited cards show an excerpt with "Show full content".
5. THE restyle SHALL include a test that compact rows show a readable summary and never a lone "{".
6. THE restyle SHALL include a test that the answer card has no text underline, 20px padding, and a focus ring on keyboard focus only.
7. THE restyle SHALL include a test that Threads render behind opaque panels, only in the gutters, skip off-viewport cards, and recompute on resize and scroll.
8. THE restyle SHALL include a test that each evidence id chip appears once per supporting fact.
9. THE restyle SHALL include an integration test against `public/data` that burning E001 on `dd7bede6` flips the verdict to ROLLOUT and loads the `without-E001` answer, and that burning an id with no precomputed file shows the Rules_Only_State.
10. THE restyle SHALL include a test that no violet tint remains, that selected-claim quotes use `--mint-hl-bg` and `--mint-hl-fg` with an inset underline, that unselected-claim quotes use a faint mint tint, and that the selected headline has a mint ring.
11. THE restyle SHALL include a test that a trigger-only verdict reads "DELETED · from trigger pod_deleted" in the VerdictTile and the same wording in the board summary line.

### Requirement 19: Static hosting and cost

**User Story:** As the project owner, I want the restyled app to stay static and free.

#### Acceptance Criteria

1. THE Morgue_App SHALL build to static files that replay precomputed answers.
2. THE Morgue_App SHALL contain no API key, backend call or paid service.
3. IF the Google Fonts request fails, THEN THE Morgue_App SHALL keep working with the system fallbacks.

### Requirement 20: Delivery order and verification

**User Story:** As a maintainer, I want the work delivered in a fixed order and verified honestly.

#### Acceptance Criteria

1. THE tasks.md of this spec SHALL list the work in this delivery order: (1) tokens, fonts and background; (2) home; (3) incident header, verdict, timeline and layout; (4) evidence column; (5) board; (6) answer column; (7) interactions; (8) threads; (9) motion; (10) mobile; (11) reduced-motion and accessibility pass, then update the Visual_Tests.
2. WHEN all tasks are complete, THE verification step SHALL run `pnpm -r test` and `pnpm --filter morgue build`.
3. IF either command fails, THEN THE verification step SHALL report each failure with its output and SHALL NOT report the work as complete.
