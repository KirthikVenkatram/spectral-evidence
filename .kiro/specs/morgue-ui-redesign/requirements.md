# Requirements Document

## Introduction

This spec redesigns the look and motion of `apps/morgue`. It is a presentation change. Markup, CSS and animation change. Data loading, domain logic, the Evidence Challenge and the existing tests keep their behaviour, except where a requirement below names a change and the affected tests are updated.

The approved design is two HTML source files, `docs/mockup/incident.dc.html` and `docs/mockup/home.dc.html` (read `docs/mockup/README.md` first). They are the source of truth for layout, spacing, colours, type, radii and animation. Their copy is illustrative: the app renders real values from bundles, classifier findings and pre-computed answers, never the mockup strings. Static interface copy (labels, step text, footer text) follows the mockup unless a requirement below says otherwise.

The signature feature is the Evidence Challenge. The user burns an evidence item, asks again, and the answer gets less certain or the board says "THE SPIRITS ARE SILENT". Every requirement here must leave it working.

### Decisions (confirmed by the product owner, plus mockup-driven decisions recorded here)

Confirmed:

- **Contrast floor.** Muted `#6b7385` has 4.21:1 on `#07080c` and 3.93:1 on the glass colour. The mockup uses it for small text in several places. Wherever the mockup sets small text in muted, the app uses secondary `#9aa3b5` (7.89:1 and 7.37:1). Muted stays for decoration and large text only.
- **Hypothesis opacity.** The mockup applies `opacity: .7` to the whole hypothesis row. The app applies 70% to the pill border and fill only. Text stays at full opacity.
- **Burned cards move to "Gone"**, replacing Requirement 10.3 of `morgue-ui`.
- **Burn button names.** Cited cards: "Burn and ask again, evidence `<id>`". Rows: "Burn evidence `<id>`".
- **"Rules only" label sits inside the answer heading.**
- **Death time.** "died at" only when evidence holds the time. Otherwise "captured at".
- **Timeline quotes are verbatim** and derived from evidence.
- **Read-only question input.**
- **"Browse cases" scrolls and focuses** instead of using a hash anchor.
- **Dropped digits and GOODBYE** from the board.

Mockup-driven (new, please review):

- **Summon label.** The mockup's button reads "Summon the answer". The visible text and the accessible name are both "Summon the answer", so the visible label is in the name. This replaces "Summon the spirits" from the earlier draft. The instruction text becomes "Pick a question, then press Summon the answer".
- **44px hit areas.** The mockup sets control heights of 28 to 36px. Visuals follow the mockup exactly. The hit area is extended to 44 by 44 CSS pixels with padding or an `::after` that does not change the visible box, because the 44px requirement is behaviour and the mockup decides only visual detail (Requirement 15.3).
- **Every present evidence item stays burnable.** The mockup shows a burn button on one cited card only. The app shows "Burn and ask again" on every cited card and a "Burn" button on every row, so the Evidence Challenge can start from any item.
- **No hint that reveals the answer.** The mockup ribbon ends with "Try burning E001 →". That hint reveals which evidence matters, which Requirement 10.6 of `morgue-ui` forbids. The ribbon shows the existing next-action text instead.
- **Quote mark keeps an underline.** The mockup's `mark` is colour only. The app adds a thin underline (Requirement 7.9 of `morgue-ui`).
- **Board in SVG.** Steering requires the board to be drawn with SVG. The mockup uses HTML spans. The app draws the dial letters, YES/NO and lens in SVG with the mockup geometry (340px box, letter radius 140px, lens 46px). The rotating conic ring and the disc stay CSS layers behind the SVG.
- **Unlit letters.** The mockup sets unlit dial letters at `rgba(230,232,239,.32)`. They are decorative (the verdict is text in the centre) and are exempt from the text contrast floor. The board is `role="img"` with a label.
- **Timeline events come from evidence only.** The mockup's fourth event ("Pod deleted, evidence at risk", ID "—") has no evidence. The app draws a deletion event only when a captured item supports it, with its ID.
- **Verdict tile.** The mockup tile reads "Rules verdict", "`<level>` by `<id>`" and the word. The app shows the classifier verdict of the Working_Bundle with the level and first citation ID of the classifier's first claim. When the classifier has no claim, it shows "no claim supported". The tile does not depend on the displayed answer, so it never contains "rules only".
- **Chips.** The mockup chips are trigger, "N evidence · M missing" and "K secrets redacted". `K` is `bundle.redaction.redactedCount`. Namespace and cluster move to the eyebrow line, as in the mockup. `collectedAt` stays in the hidden fact list and in the title time.
- **Title time.** "died at HH:MM" uses UTC hours and minutes from the evidence time, with the full ISO time in the `<time>` element.
- **Case numbers.** "CASE 00N" and the home card tags use the 1-based position in the home sort order. The first Grimstone case is tagged "FEATURED".
- **Breadcrumb.** "Spectral Evidence / Cases / `<pod>`". Both links go to `#/`. The "Cases" link has the accessible name "Cases, back to the morgue", so existing queries for "back to the morgue" (as a regular expression) still match.
- **Restore all** is a ghost button as in the mockup. "Summon the answer" is the one Primary_Button on the incident page.
- **Home header.** "How it works" and "Cases" scroll to their sections and focus the section heading. They are buttons, not `#how` or `#cases` anchors, because the app uses hash routing. The "GitHub" link goes to the repository (`https://github.com/KirthikVenkatram/spectral-evidence`, the configured `origin`), with `rel="noopener noreferrer"`.
- **Home copy.** The hero, steps and footer copy follow the mockup. The three step texts replace those of Requirement 3.2 of `morgue-ui`, and the tests are updated. The `h1` is the tagline "No spectral evidence. Only what the pod left behind.", and the product name sits in the header bar.
- **Preview card.** The mockup card shows a question, an answer sentence, a level pill and two burn lines. The index has only verdicts, so the app computes the preview live from the classifier on one Bundle: the verdict word, the first claim text and level, and for the first two evidence IDs cited by that claim, what happens when each is burned (verdict change, level change, or no change), using the existing `burn` and `classify` code paths. The card is labelled as rules computed in the browser.
- **Case cards.** The mockup uses anchors. The app keeps a native `button`. The mockup shows no collected time. The app adds a small `collectedAt` line, because Requirement 3.4 of `morgue-ui` requires it.
- **No answer-text accent.** The mockup colours a phrase of the headline claim in Instrument Serif. A phrase cannot be derived from real data, so the headline claim is plain text.
- **Aurora.** Per-page glows and a 16 s drift, exactly as in the mockup. This replaces the "30 s or longer" of the earlier draft.
- **Filter control.** Buttons with `aria-pressed`, as in the mockup, not a radio group.
- **Fonts.** Google Fonts URL as in the mockup (`Instrument+Serif:ital@0;1`), with `display=swap` and system fallbacks. First load makes a request to Google. Costs nothing.
- **Out of scope.** Any change to `packages/*`, to the behaviour of existing `src/domain/*`, to `src/data/*`, to `scripts/`, to pre-computed data, and any backend, LLM call, sound or paid service. `docs/mockup/support.js` is referenced by the mockup but is not in the repository and is not needed.

## Glossary

Terms from `morgue-ui` keep their meaning (Bundle, Evidence_Card, Burn, Burned_Set, Working_Bundle, Rules_Only, Change_Summary, Selected_Claim, Quote_Mark, Reduced_Motion, Verdict_Word). New terms:

- **Aurora**: The two blurred, drifting glow layers behind the page.
- **Glass_Panel**: A translucent panel with a 1px border and 18px radius.
- **Primary_Button**: A button with the animated teal-violet gradient sweep.
- **Breadcrumb_Bar**: The glass bar at the top of the Incident_Page.
- **Verdict_Tile**: The tile at the right of the incident title.
- **Timeline_Strip** and **Timeline_Event**: The strip of key events and one event on it.
- **Filter_Control**: The All / Cited / Missing segmented control.
- **Cited_Card**: An Evidence_Card whose ID is cited by any claim of the displayed answer.
- **Evidence_Row**: The compact form of an evidence item that no claim cites.
- **Gone_Section**: The section listing burned and missing evidence as dashed rows.
- **Dial**: The circular board that replaces the rectangular Ouija_Board.
- **Lens**: The glowing planchette on the Dial.
- **Result_Ribbon**: The ribbon showing the Change_Summary after a Burn.
- **Answer_Card**, **Certainty_Meter**, **Level_Pill**: The headline claim card, its 3-segment meter and the level pill.
- **Thread**: An animated SVG line from the Selected_Claim to a cited Evidence_Card.
- **Rules_Only_Label**: The visible "Rules only" label on an answer built from classifier Findings.
- **Case_Card**: One home-screen Bundle entry (the restyled Drawer).
- **Mockup**: `docs/mockup/incident.dc.html` and `docs/mockup/home.dc.html`.

## Requirements

### Requirement 1: Design tokens and fonts

**User Story:** As a user, I want a consistent look, so that the app feels like one product.

#### Acceptance Criteria

1. THE Morgue SHALL define CSS custom properties for: background `#07080c`; text `#e6e8ef`; text-3 `#c3c9d6`; secondary `#9aa3b5`; muted `#6b7385`; teal `#5eead4`; violet `#a78bfa`; rose `#fb7185`; amber `#fbbf24`; link `#a5b4fc` and link hover `#c7d2fe`; glass `rgba(16,18,26,.65)`; glass border `rgba(255,255,255,.08)`; panel radius `18px`; aurora violet and teal.
2. THE Morgue SHALL load Geist (400 to 700), Geist Mono (400, 500) and Instrument Serif (regular and italic) from Google Fonts with `<link>` tags in `index.html` using the Mockup's URL and `display=swap`.
3. THE Morgue SHALL use Geist for interface text, Instrument Serif italic only for accent phrases, and Geist Mono for evidence content, IDs, chips and tags.
4. THE Morgue SHALL define system-font fallbacks for each family.
5. THE Morgue SHALL use teal for cited and verified state, violet for accent, rose for the verdict and burning, and amber for probable.
6. THE Morgue SHALL keep the `.evidence-text`, `mark` and `visually-hidden` helper behaviours (monospace, wrapping, underline on quote marks, screen-reader-only text).
7. THE Morgue SHALL add no paid service and no font file to the repository.

### Requirement 2: Shell, aurora, glass and buttons

**User Story:** As a user, I want an atmospheric but readable page, so that the theme never gets in the way.

#### Acceptance Criteria

1. THE Morgue SHALL render two Aurora layers behind the content with the Mockup's size, position, colour, blur, drift keyframes and delay, one set for the home screen and one for the Incident_Page.
2. THE Aurora layers SHALL be `aria-hidden="true"`, `pointer-events: none` and below all content.
3. THE Morgue SHALL render panels as Glass_Panels with the glass colour, a 1px border, the panel radius and a backdrop blur.
4. THE Primary_Button SHALL use the Mockup's `sweep` gradient (`#5eead4, #a78bfa, #5eead4`, 200% size, 6 s linear loop) with text `#07080c`.
5. THE Morgue SHALL show one Primary_Button as the main next action on each screen: "Summon the answer" on the Incident_Page and "Open the Grimstone case" on the home screen.
6. WHILE Reduced_Motion is set, THE Aurora SHALL be static and THE Primary_Button sweep SHALL be static.
7. WHERE `backdrop-filter` is unsupported, THE Glass_Panel SHALL stay readable on a solid fallback.

### Requirement 3: Incident header

**User Story:** As an SRE, I want to see which pod died and what the rules say about it, so that I know what I am looking at.

#### Acceptance Criteria

1. THE Incident_Page SHALL show a Breadcrumb_Bar with the logo mark, "Spectral Evidence" (link to `#/`), "Cases" (link to `#/`, accessible name "Cases, back to the morgue"), the pod name, a pill with a pulsing dot and the text "rules running in your browser", and the "Restore all" button.
2. THE "Restore all" button SHALL keep its behaviour from Requirement 9.10 to 9.12 of `morgue-ui` (disabled while nothing is burned, the count of burned items while enabled).
3. THE Incident_Page SHALL show an eyebrow line "CASE 00N · `<NAMESPACE>` · `<CLUSTER>`" in uppercase Geist Mono.
4. THE Incident_Page SHALL show one `<h1 tabIndex={-1}>` with the pod name followed by the accent phrase "died at HH:MM" in Instrument Serif italic violet. WHERE the evidence holds no death time, the phrase SHALL be "captured at HH:MM" using `collectedAt`.
5. THE Incident_Page SHALL show chips: the trigger, "`N` evidence · `M` missing" and "`K` secrets redacted".
6. THE Incident_Page SHALL show a Verdict_Tile as in the Decisions section.
7. THE Incident_Page SHALL keep the pod, namespace, trigger, cluster and collected-at facts available as a visually hidden `<dl>`.
8. THE live dot SHALL pulse and SHALL be static under Reduced_Motion. The text beside it carries the meaning.

### Requirement 4: Timeline strip

**User Story:** As an SRE, I want the sequence of key events, so that I can see what happened before the pod died.

#### Acceptance Criteria

1. THE Incident_Page SHALL show a Timeline_Strip: an `<ol aria-label="Timeline">` in an auto-fit grid (`minmax(180px, 1fr)`), each event a glowing dot, a "`HH:MM:SS` · `<id>`" line and a text line. Dot colours: rollout violet, restart amber, termination rose, deletion muted.
2. THE Timeline_Strip SHALL be able to show rollout, restart, termination and deletion events.
3. EACH Timeline_Event SHALL be derived from exactly one evidence item and SHALL carry a quote that occurs verbatim in that item's `content`.
4. EACH Timeline_Event SHALL link to its evidence: activating it focuses the card or row with that ID, like a Citation_Chip (Requirement 7.5 of `morgue-ui`).
5. WHEN an event's evidence has been burned, THE Timeline_Event SHALL show the text "burned" and SHALL not link.
6. THE Timeline_Strip SHALL derive events only from the Bundle and SHALL NOT invent an event, time or label.
7. WHEN no event can be derived, THE Timeline_Strip SHALL show "No timeline events recorded".
8. THE derivation SHALL be a pure function in a new file under `src/domain/`.

### Requirement 5: Three-column layout

**User Story:** As an SRE, I want evidence, board and answer side by side, so that I can read the answer against its evidence.

#### Acceptance Criteria

1. THE Incident_Page SHALL arrange three flex columns that wrap, with `flex: 1 1 320px` (Evidence), `flex: 1.25 1 420px` (Dial) and `flex: 1.1 1 340px` (Answer), `gap: 20px` and `align-items: flex-start`, as in the Mockup.
2. WHEN the columns wrap, THEY SHALL stay in DOM order (Evidence, Dial, Answer), and the order SHALL NOT be changed with CSS `order`.
3. THE page container SHALL be `max-width: 1440px`, with the Mockup's padding and gap.
4. THE layout SHALL not scroll horizontally at 360px width.
5. THE Dial column SHALL stay in the DOM and readable before the spelling completes (Requirement 8.6 of `morgue-ui`).

### Requirement 6: Evidence column

**User Story:** As an SRE, I want to see which evidence the answer rests on and what is gone, so that I can check the answer myself.

#### Acceptance Criteria

1. THE Evidence column SHALL show the heading "Evidence" and a Filter_Control (`role="group"`, `aria-label="Filter"`) with buttons All, Cited and Missing using `aria-pressed`, each with a count in its accessible name.
2. THE Filter_Control SHALL default to All, SHALL hold view state only, and SHALL NOT change the Burned_Set, the Selected_Claim or the displayed answer.
3. WHEN the filter is All, THE column SHALL show Cited_Cards, Evidence_Rows and the Gone_Section. WHEN Cited, only Cited_Cards. WHEN Missing, only the Gone_Section.
4. WHEN a filter shows nothing, THE column SHALL show a sentence saying why.
5. EACH Cited_Card SHALL follow the Mockup: teal id in Geist Mono, kind with underscores shown as spaces, "cited · `<claim ids>`" at the right (the displayed claims that cite it), the content preview in Geist Mono, a pulsing teal outline, and the button "Burn and ask again" with a flame icon.
6. WHEN a claim is selected, THE Cited_Card of each cited item SHALL highlight the cited quote (Mockup `mark` colours plus an underline) and SHALL expose "cited by claim `<id>`" to assistive technology.
7. EACH Evidence_Row SHALL show the evidence ID, a one-line summary of the content, the kind at the right, an expand control for the full content and a "Burn" button.
8. EACH Cited_Card and Evidence_Row SHALL keep "Show full content" and "Show less", the auto-expansion when a cited quote is outside the preview, and text-only rendering (Requirements 6.3, 6.5, 7.7 of `morgue-ui`).
9. THE column SHALL order evidence by ID ascending within the cited and uncited groups.
10. THE Gone_Section SHALL show the heading "GONE" and dashed rows: one per burned item (rose ID, kind, "burned in Evidence Challenge") and one per missing record (kind and reason).
11. THE column SHALL keep `data-evidence-id` and `id="evidence-<id>"` on live cards and rows and `data-burned-id` on burned rows.
12. THE pulsing outline SHALL be static under Reduced_Motion and SHALL be accompanied by the text "cited", so cited state does not depend on the pulse or on colour.

### Requirement 7: Dial column

**User Story:** As an SRE, I want to ask a question and watch the board spell the verdict, so that the answer arrives clearly.

#### Acceptance Criteria

1. THE Dial column SHALL show the label "Ask the spirits", a read-only input holding the selected question, and chips for the preset questions.
2. THE question controls SHALL keep the existing behaviour: one preset selected at a time, the first selected on open, `data-testid="question-<n>"` on each choice, inside a `fieldset` with a legend.
3. THE Dial SHALL be 340px (`max-width: 100%`, square) with a conic ring rotating over 16 s, an inner disc, an inner ring at 46px inset, the 26 letters on a circle of radius 140px starting at the top and running clockwise, and YES and NO near the top, as in the Mockup. The letters, words and Lens SHALL be SVG.
4. WHEN "Summon the answer" is activated, THE Lens (46px) SHALL glide to each letter of the Verdict_Word in order with spring easing, finishing within 2 seconds for any word (Requirement 8.4 of `morgue-ui`). WHILE idle, THE Lens SHALL float (3.4 s loop).
5. THE letters of the Verdict_Word SHALL light up in teal with a glow and a 1.4 s pulse once spelled.
6. THE Dial centre SHALL show "THE SPIRITS SAY", the Verdict_Word at 64px with the white-to-violet gradient, and a one-line Instrument Serif italic summary built from the displayed answer's first claim as "`<level>`, by `<id>` and `<id>`" (the claim's own level and first two cited IDs, never a repeat of the claim text). A silent answer shows the silent text as the word and no summary. Before the first ask and while spelling, the centre shows the existing status text in a smaller size.
7. THE Dial SHALL keep the `aria-live` announcement once per ask, the silent text, completion of a running spelling at once on a new ask, and the Motion library (Requirements 8.5, 8.7 to 8.10 of `morgue-ui`).
8. THE Dial SHALL keep the `data-testid` values `ouija-svg`, `planchette`, `ouija-text` and `ouija-live`, and the `data-letter` and `data-word` attributes.
9. THE "Summon the answer" button SHALL be the Primary_Button (min height 48px, radius 12px, bold 15px).
10. WHEN a Burn has changed the answer, THE Dial column SHALL show the Result_Ribbon (rose-tinted, `role="status"` region) with a "`<id>` burned" tag, the Change_Summary lines and the next-action text.
11. THE Result_Ribbon SHALL keep the heading that receives focus after a Burn (Requirement 10.1 of `morgue-ui`), the "No change" text and the "less certain" text.
12. WHILE Reduced_Motion is set, THE ring and Lens float SHALL be static and the Lens SHALL jump to the last letter with no travel, with the verdict and live announcement unchanged (Requirement 8.5 of `morgue-ui`).

### Requirement 8: Answer column

**User Story:** As an SRE, I want the answer, how sure it is and what backs it, so that I know how far to trust it.

#### Acceptance Criteria

1. THE Answer_Card SHALL be a gradient-bordered card (1px gradient `140deg`, violet, teal, white; inner `#10121a`, radius 17px, padding 20px) with the label "Answer · `<claim id>`", a Level_Pill, the headline claim text at 22px, a Certainty_Meter and Citation_Chips.
2. THE headline claim SHALL be the first claim of the displayed answer and SHALL be selectable with `aria-pressed`, click, Enter and Space.
3. THE Certainty_Meter SHALL have three 6px segments, fill up to the headline claim's level (amber for probable, teal for confirmed, violet for hypothesis), show the labels "hypothesis", "probable", "confirmed" beneath, and carry an accessible name stating the level.
4. WHEN the headline claim's level changes, THE Certainty_Meter SHALL animate between the two levels.
5. A Citation_Chip SHALL show "`<id>` “`<quote>`”" in Geist Mono on a teal tint, with the quote truncated visually and complete in the DOM. Activating a chip focuses the cited card. A chip for burned evidence shows "`<id>` burned" and does not link.
6. THE "Supporting facts" panel SHALL list every other claim with a Level_Pill (min width 82px), the claim text at 15px and its IDs, with the same selection behaviour as the headline claim.
7. THE Level_Pill SHALL be solid teal-tinted for confirmed, amber-tinted for probable, and dashed violet for hypothesis, with 70% opacity on border and fill only.
8. THE Level_Pill SHALL show the level as text with a distinct icon (Requirement 5.6 of `morgue-ui`), and a hypothesis SHALL never be described as "confirmed" or "established".
9. THE Answer column SHALL show a dashed card "The spirits can't see" listing `cannotEstablish`, and "The spirits cannot see: nothing recorded as missing" when the list is empty.
10. WHEN the answer is pre-computed, THE provenance line SHALL show "✓ quotes verified verbatim", "✓ certainty capped by rules", the model, "pre-computed and validated", the provider host and the time (Requirement 5.9 of `morgue-ui`).
11. WHEN the answer is Rules_Only, THE provenance line SHALL say "Built by the classifier from the captured evidence, no model" and SHALL NOT say "pre-computed", name a model or contain "rules only".
12. IF the displayed answer is silent, THEN THE Answer column SHALL show "THE SPIRITS ARE SILENT", no claims, the "can't see" card and the provenance line.
13. THE redesign SHALL display no claim, level or citation that the answer does not hold.

### Requirement 9: Rules-only labelling

**User Story:** As an SRE, I want to know when no model answer exists, so that I never mistake classifier output for an investigation.

#### Acceptance Criteria

1. WHENEVER the displayed answer is built from classifier Findings because no pre-computed answer exists for the current burn state, THE Answer column SHALL show a Rules_Only_Label reading "Rules only", visible without hover or focus.
2. THE label SHALL be present for: two or more burned items, a single burn with no matching variant, a failed pre-computed load, and a Bundle with no preset question. WHERE the current code shows no answer before the first ask, THE redesign SHALL keep showing none and SHALL NOT add an unlabelled placeholder.
3. THE label SHALL sit inside the answer section heading (`h2`, visually hidden text "The spirits answer", visible label), so that the heading's accessible name contains "Rules only", together with the notice text where one exists (Requirements 5.11, 5.13, 9.5 of `morgue-ui`). Exactly one element on the page SHALL contain "rules only" (case-insensitive) at a time, and none when a pre-computed answer is displayed.
4. THE Verdict_Tile SHALL NOT contain the phrase "rules only".
5. FOR ALL displayed answers, THE Answer column SHALL show either the Rules_Only_Label or the pre-computed provenance line, never neither and never both (property).

### Requirement 10: Interactions and motion

**User Story:** As an SRE, I want motion that shows cause and effect, so that I can follow what a claim rests on and what a burn removed.

#### Acceptance Criteria

1. WHEN a claim is selected, THE Incident_Page SHALL draw a Thread from the claim to each cited Evidence_Card that is on screen in the current filter, animated over 300 ms, and SHALL scroll the first cited card into view (Requirement 7.4 of `morgue-ui`).
2. THE Thread overlay SHALL be an SVG layer with `aria-hidden="true"` and `pointer-events: none`, SHALL follow layout changes, and SHALL be removed when the claim is deselected.
3. Selection, highlight, scroll and focus SHALL not depend on the Threads. A Thread that cannot be placed SHALL be skipped without an error.
4. WHEN a Burn button is activated, THE burned item SHALL play an ember-to-ash dissolve over 600 ms and SHALL then appear in the Gone_Section.
5. THE Burn state change (`withoutEvidence`, `classify`, the displayed answer, the Change_Summary, focus) SHALL apply at the moment of activation. THE dissolve is visual only and SHALL not delay or block any of them.
6. THE dissolve layer SHALL be `aria-hidden` and hold no evidence text.
7. THE Certainty_Meter SHALL animate between levels.
8. WHILE Reduced_Motion is set, THE Morgue SHALL play no animation (aurora, sweep, ring, float, pulse, lit, rise, Lens travel, Thread draw, dissolve, meter, hover lift), and scrolling SHALL be instant. State changes SHALL still be visible at once.
9. THE Morgue SHALL read Reduced_Motion through one shared hook in new code and SHALL react to changes.
10. THE Morgue SHALL play no sound.

### Requirement 11: Home screen

**User Story:** As a visitor, I want to understand the product and open a case at once, so that I can try the Evidence Challenge.

#### Acceptance Criteria

1. THE home screen SHALL show a header bar (logo mark, "Spectral Evidence", "How it works" and "Cases" scroll buttons, and the "GitHub" link) and a split hero: badge "Kubernetes incident forensics · Kiroween 2026", the `h1` "No spectral evidence." with the second line "Only what the pod left behind." in Instrument Serif italic with a violet-to-teal gradient, the description paragraph, "Open the Grimstone case" (Primary_Button) and "Browse cases"; at the right the preview card. The hero SHALL rise in on load (Mockup `rise`).
2. THE `h1` SHALL be the only `h1`, SHALL have `tabIndex={-1}`, and its accessible name SHALL be "No spectral evidence. Only what the pod left behind." (Requirement 4.5 of `morgue-ui`).
3. "Open the Grimstone case" SHALL open the first Bundle (in home sort order) whose namespace or pod name contains "ravenbank" or "grimstone" (case-insensitive), else the first case.
4. "Browse cases" and the header scroll buttons SHALL scroll the section into view, move focus to its heading and SHALL NOT change `location.hash`.
5. THE preview card SHALL show the pod name and namespace, a 112px mini dial with the spinning ring and verdict word, the first claim text and level pill, and up to two burn lines computed as in the Decisions section. WHEN nothing can be computed, THE card SHALL say so.
6. THE case grid SHALL be `repeat(auto-fill, minmax(230px, 1fr))` with `gap: 14px`, under the heading "The morgue", with the count of cases and the instruction "Open a drawer to question the spirits".
7. EACH Case_Card SHALL show the tag ("00N", "FEATURED · 00N" for the Grimstone pick), a verdict pill (Mockup colours: OOM rose, DELETED grey, PROBE amber, IMAGE blue, others violet or grey), the pod name at 18px, "`<namespace>` · `<trigger>`" in Geist Mono, an evidence bar with "`present` / `present + missing`", the `collectedAt` time, and the hover lift (Mockup `card` rule), also on keyboard focus.
8. EACH Case_Card SHALL be a native button that opens the Incident_Page on click, Enter and Space, SHALL keep the "could not be classified" fallback, and SHALL keep the sort order (Requirements 3.4 to 3.9 of `morgue-ui`).
9. THE home screen SHALL show three numbered step cards with the Mockup copy, in an `<ol aria-label="How it works">` with three list items, and the footer with the Mockup text.
10. THE hover lift and `rise` SHALL be static under Reduced_Motion.

### Requirement 12: Accessibility

**User Story:** As a keyboard or low-vision user, I want the same function, so that the theme never blocks the task.

#### Acceptance Criteria

1. THE Morgue SHALL show a violet focus ring on every focusable element: at least 2px, offset, with at least 3:1 contrast against the adjacent colour.
2. EVERY interactive control SHALL have a hit area of at least 44 by 44 CSS pixels (see Decisions).
3. THE Morgue SHALL give text at least 4.5:1 contrast against its actual background (glass over page background, and page background), and large text and component borders at least 3:1. Decorative text (the unlit dial letters) is exempt.
4. THE token pairs used for text SHALL be checked by a test that computes the ratios, including alpha blending of glass over the background.
5. EVERY claim level, the Verdict_Word, the cited state, the burned state and the Rules_Only_Label SHALL be present as text.
6. THE Morgue SHALL be operable by keyboard in a logical tab order, and focus SHALL stay visible after a Burn.
7. THE page SHALL keep a single `<h1>` per screen, a `main` landmark, and unique accessible names for repeated controls.

### Requirement 13: Behaviour preserved

**User Story:** As a maintainer, I want the redesign to change only presentation, so that the Evidence Challenge and the data flow are not at risk.

#### Acceptance Criteria

1. THE redesign SHALL NOT change `src/data/`, `scripts/`, `public/data/`, `packages/*`, `src/hooks/useIncidentState.ts` behaviour, or any existing file in `src/domain/`. New pure helpers go in new files.
2. THE redesign SHALL keep the hash routes, the data loader, the burn and restore flow, the exact-single-burn variant matching, the change summary lines and the level-never-raised property.
3. THE redesign SHALL keep the exported component names, props and file names of `App`, `HomeScreen`, `IncidentPage`, `OuijaBoard`, `Parchment`, `EvidenceBoard`, `EvidenceCard`, `Drawer`, `ClaimRow`, `LevelBadge`, `ChangeSummary`, `CannotSeeList`, `ProvenanceFooter` and `EmptyGrave`. New components are added beside them, and new props are optional.
4. THE redesign SHALL import shared types from `@spectral/schema` and `@spectral/classifier` only, SHALL NOT import `@spectral/investigator`, and SHALL add no dependency.
5. THE built output SHALL contain no API key name, no `.env` content and no investigator code, and `scripts/build-output.test.ts` SHALL keep passing unchanged.
6. THE Evidence Challenge SHALL remain reachable by keyboard and pointer: a user SHALL be able to burn any present evidence item, see the answer change, and restore.

### Requirement 14: Tests

**User Story:** As a maintainer, I want tests that guard the redesign, so that it can change safely.

#### Acceptance Criteria

1. THE tasks SHALL include test tasks, none optional, and the morgue tests SHALL run after each task.
2. THE existing tests SHALL pass after the redesign, except tests that assert a string or structure a requirement changes. Those tests SHALL be updated in the same task as the change (see the "Test changes" table in `design.md`).
3. THE tests SHALL cover: tokens and contrast; timeline derivation; filter; cited versus row cards; Gone section; dissolve; dial layout and spelling; answer card, meter and pills; Rules_Only_Label; threads; home hero, grid and steps; reduced motion for every animated element; focus and keyboard.
4. THE tests SHALL include a fast-check property that every derived Timeline_Event cites an existing evidence ID and a quote that occurs verbatim in that item's content.
5. THE tests SHALL include a fast-check property that for any displayed answer the answer column shows exactly one of the Rules_Only_Label or the pre-computed provenance line.
6. THE tests SHALL include a fast-check property that the 26 Dial letters are distinct, on one circle, and in alphabet order around it.
7. THE tests SHALL include an Evidence Challenge regression: burning from a Cited_Card and from an Evidence_Row each remove the item from the live list, add it to the Gone_Section, update the verdict and show the Result_Ribbon.
8. THE tests SHALL use only synthetic fixtures in `fixtures/` and files in `public/data/`, and SHALL build any secret-shaped value with the fake-secrets helpers.

### Requirement 15: Fidelity to the mockup

**User Story:** As the product owner, I want the app to match the approved mockup, so that the shipped UI is the one that was designed.

#### Acceptance Criteria

1. THE implementation SHALL take sizes, colours, radii, gaps, font sizes and animation keyframes from the inline styles and the `<style>` block of the Mockup files.
2. WHERE the Mockup and a requirement here disagree, the requirement SHALL decide, and the difference SHALL be listed in the Decisions section above and in the "Mockup deviations" table of `design.md`.
3. THE Mockup cannot be rendered in a browser because `support.js`, which it loads, is not in the repository. THE final task SHALL therefore audit the app's CSS against the measurements table in `design.md` value by value, and SHALL list any remaining difference. A side-by-side render is possible only if the product owner supplies `support.js` or screenshots.
