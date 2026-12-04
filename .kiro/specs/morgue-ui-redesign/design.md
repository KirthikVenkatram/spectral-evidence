# Design Document

## Overview

The redesign replaces markup, CSS and animation in `apps/morgue/src/components` and `src/styles`. Data flow stays as it is: `App` loads data, `IncidentPage` calls `useIncidentState`, domain functions decide the displayed answer. The redesign reads the same props and hook result and renders them differently.

The Mockup (`docs/mockup/incident.dc.html`, `docs/mockup/home.dc.html`) is the visual source of truth. This document records the numbers taken from it, how they map to components, and where the app deliberately differs.

Three kinds of change:

1. **Restyle in place.** `App`, `HomeScreen`, `Drawer`, `IncidentPage`, `OuijaBoard`, `Parchment`, `ClaimRow`, `LevelBadge`, `ProvenanceFooter`, `CannotSeeList`, `ChangeSummary`, `EvidenceBoard`, `EvidenceCard`, `EmptyGrave` keep file names, exports and props (new props optional).
2. **New presentational components** beside them.
3. **New pure view helpers** in new files under `src/domain/` and one hook `src/hooks/useReducedMotion.ts`. No existing domain file changes.

## Mockup measurements

All values below come from the Mockup. Components use them literally.

### Global

| Item | Value |
| --- | --- |
| Background / text | `#07080c` / `#e6e8ef`, font Geist |
| Text tiers | `#e6e8ef`, `#c3c9d6` (text-3), `#9aa3b5` (secondary), `#6b7385` (muted, decoration only) |
| Link | `#a5b4fc`, hover `#c7d2fe` |
| Glass panel | `rgba(16,18,26,.65)` (cards also use `.6`, timeline `.5`), border `1px rgba(255,255,255,.08)`, radius 18px (header 14px, timeline 14px, small cards 16px) |
| Keyframes | `spin` (360deg), `float` (translate(-50%,-50%) to (-50%,-58%), 3.4s ease-in-out), `aurora` (translate(60px,-40px) scale(1.15), 16s ease-in-out; home 70px), `pulse` (2.4s, teal box-shadow 0 0 0 1px .45 to .95 plus 0 0 32px .22), `lit` (opacity .6 to 1, 1.4s), `sweep` (background-position 200% to -200%, 6s linear), `rise` (opacity 0, translateY(16px) to none, .8s cubic-bezier(.2,.8,.2,1)) |
| Reduced motion | `*{animation:none!important;transition:none!important}` |

### Incident page

| Part | Values |
| --- | --- |
| Container | `max-width 1440px`, `padding 20px clamp(16px,3vw,40px) 48px`, column flex, `gap 20px` |
| Aurora A | `top -220px; left 18%; 620x520`, radial `rgba(124,58,237,.28)` to 0 at 65%, `blur(30px)` |
| Aurora B | `top 120px; right -160px; 560x480`, radial `rgba(20,184,166,.2)`, `blur(30px)`, `animation-delay -7s` |
| Breadcrumb bar | flex wrap, space-between, `padding 10px 14px`, radius 14, border `.08`, bg `rgba(16,18,26,.6)`, `backdrop-filter blur(14px)`. Logo mark 22px, radius 7, `conic-gradient(from 200deg,#5eead4,#a78bfa,#5eead4)`. Nav font 14px secondary, current page `#e6e8ef`. Live pill: `padding 6px 10px`, radius 999, bg `rgba(94,234,212,.1)`, teal, mono 12px, dot 6px with `lit`. Restore all: `min-height 36px`, `padding 6px 14px`, radius 9, border `rgba(255,255,255,.12)`, bg `rgba(255,255,255,.04)`, 500 14px |
| Title block | eyebrow mono 12px, `letter-spacing .08em`, secondary. h1 `clamp(32px,4vw,48px)`, 600, `letter-spacing -.02em`, line-height 1. Accent: Instrument Serif italic 400, `#a78bfa`. Chips: mono 12px, `#c3c9d6`, `padding 4px 9px`, radius 7, bg `rgba(255,255,255,.06)` |
| Verdict tile | `padding 14px 18px`, radius 16, border `rgba(251,113,133,.35)`, bg `linear-gradient(135deg, rgba(251,113,133,.12), rgba(16,18,26,.6))`; label 13px secondary; word 44px 700 `letter-spacing -.03em` rose |
| Timeline | `ol`, `padding 16px 18px`, radius 14, border `.07`, bg `rgba(16,18,26,.5)`, grid `repeat(auto-fit,minmax(180px,1fr))`, gap 14. Dot 10px with `box-shadow 0 0 12px <colour>`. Meta mono 12px secondary. Text 15px. Colours: violet `#a78bfa`, amber `#fbbf24`, rose `#fb7185`, muted `#6b7385` |
| Columns | flex wrap, gap 20, `align-items flex-start`. Evidence `1 1 320px`, Dial `1.25 1 420px`, Answer `1.1 1 340px`, all `min-width 0` |
| Evidence panel | radius 18, padding 16, gap 10. Filter: group `padding 3px`, radius 9, bg `rgba(255,255,255,.05)`; active button bg `rgba(255,255,255,.12)`; 500 13px; inactive secondary. Cited card: radius 12, bg `rgba(94,234,212,.05)`, padding 12, `pulse`. Header 13px: ID mono 500 teal, kind secondary, right "cited · a1 a2" 12px teal. Content mono 12px/1.6 `#c3c9d6`. `mark`: bg `rgba(94,234,212,.22)`, `#ccfbf1`, radius 3, padding 0 3. Burn button: border `rgba(251,113,133,.35)`, rose, radius 8, 500 13px, flame icon 13px. Row: `padding 9px 10px`, radius 10, 13px, ID mono secondary, text `#c3c9d6` flex 1, kind mono 11px, hover bg `rgba(255,255,255,.035)`. Gone: top border dashed `rgba(255,255,255,.1)`, label 12px `letter-spacing .08em`; burned row dashed `rgba(251,113,133,.3)`, ID rose; missing row dashed `rgba(255,255,255,.12)` |
| Dial panel | radius 18, padding 18, centred column, gap 16. Label 13px secondary. Input: `min-height 46px`, `padding 10px 14px`, radius 12, border `rgba(167,139,250,.5)`, bg `rgba(7,8,12,.6)`, 500 16px, ring `0 0 0 4px rgba(167,139,250,.12)`. Chips: `min-height 32px`, `padding 4px 12px`, radius 999, border `rgba(255,255,255,.12)`, 13px `#c3c9d6` |
| Dial | 340px square (`max-width 100%`). Ring: `conic-gradient(from 0deg, rgba(94,234,212,0), #5eead4, #a78bfa, rgba(167,139,250,0) 55%)`, `spin 16s linear`. Disc: `inset 2px`, `radial-gradient(circle at 50% 40%, #151827, #0a0b12 70%)`. Inner ring: `inset 46px`, border `rgba(255,255,255,.07)`. Letters: mono 500 14px, radius 140px from centre, A at top, clockwise; unlit `rgba(230,232,239,.32)`; lit teal, glow `0 0 12px #5eead4`, `lit` animation. YES/NO: `top 24%`, centred, gap 40, 600 12px, `letter-spacing .14em`, YES teal, NO muted. Lens: 46px, border 2px teal, bg `rgba(94,234,212,.12)`, glow `0 0 24px rgba(94,234,212,.6)`, rest at centre offset (-11px, +159px), `float`. Centre: caption 12px `letter-spacing .16em` secondary; word 64px 700 `letter-spacing .08em` gradient `linear-gradient(180deg,#fff,#a78bfa)`; summary Instrument Serif italic 18px violet |
| Summon | `min-height 48px`, `padding 0 28px`, radius 12, `sweep`, `#07080c`, 700 15px |
| Ribbon | `padding 12px 14px`, radius 12, bg `rgba(251,113,133,.07)`, border `rgba(251,113,133,.22)`, 14px; tag mono 12px rose; text `#c3c9d6` flex `1 1 200px` |
| Answer card | outer radius 18, padding 1, `linear-gradient(140deg, rgba(167,139,250,.7), rgba(94,234,212,.4), rgba(255,255,255,.06))`; inner radius 17, bg `#10121a`, padding 20, gap 14. Label 13px secondary. Pill: `padding 4px 10px`, radius 999, 12px 600, amber tint `rgba(251,191,36,.14)`. Claim 22px/1.35 500 `letter-spacing -.01em`. Meter: grid 3, gap 4, segments 6px radius 3, empty `rgba(255,255,255,.1)`. Labels 11px. Chips mono 12px, `padding 4px 9px`, radius 7, bg `rgba(94,234,212,.1)`, teal |
| Supporting facts | panel radius 18, padding 16, gap 12; title 13px secondary; row pill `min-width 82px`, 11px 600, `padding 3px 0`, radius 999; confirmed bg/border `rgba(94,234,212,.15)`; hypothesis transparent, violet, dashed `rgba(167,139,250,.6)`; text 15px/1.4 `#c3c9d6`; IDs mono 11px |
| Can't see | radius 18, border dashed `rgba(255,255,255,.12)`, padding `14px 16px`; title 13px secondary; text 14px `#c3c9d6` |
| Provenance | flex wrap, gap `6px 14px`, mono 11px |

### Home

| Part | Values |
| --- | --- |
| Container | `max-width 1280px`, `padding 22px clamp(16px,4vw,48px) 56px`, column, `gap 64px` |
| Aurora A / B | A: `top -260px; left 8%; 760x620`, `.32`, `blur(40px)`. B: `top 40px; right -120px; 620x540`, `.24`, `blur(40px)`, delay `-8s` |
| Header | logo 26px radius 8, name 600 17px; nav 15px `#c3c9d6`, GitHub link `padding 8px 14px`, radius 9, border `rgba(255,255,255,.14)` |
| Hero | flex wrap, gap 48, centred. Left `1.2 1 480px`, gap 22, `rise`. Right `1 1 380px`, `rise` delay .15s. Badge mono 12px teal, border `rgba(94,234,212,.3)`, bg `rgba(94,234,212,.08)`, `padding 6px 12px`, radius 999. h1 `clamp(42px,5.6vw,76px)` 600 `letter-spacing -.035em` line-height 1; second line Instrument Serif italic, `linear-gradient(90deg,#a78bfa,#5eead4)` text. Paragraph 19px/1.55 secondary, `max-width 560px`. Buttons `min-height 50px`, radius 12, primary `padding 0 24px` 700 16px, ghost `padding 0 22px` border `rgba(255,255,255,.14)` |
| Preview card | outer radius 22, padding 1, gradient as the answer card; inner radius 21, bg `rgba(13,15,23,.92)`, padding 22, gap 16. Header 13px secondary / mono. Mini dial 112px (ring `spin 14s`, inner `inset 2px` `#0a0b12`, word 28px 700 `letter-spacing .06em`). Question 13px secondary; result 18px/1.35; pill. Burn lines 14px, top border `rgba(255,255,255,.07)`, IDs mono rose |
| Cases | h2 26px 600 `letter-spacing -.02em`; caption mono 13px; grid `repeat(auto-fill,minmax(230px,1fr))` gap 14. Card: padding 18, radius 16, border `.08`, bg `rgba(16,18,26,.6)`, gap 12; tag mono 11px; pill `padding 3px 10px`, 12px 700 `letter-spacing .04em`; pod 18px 600; meta mono 12px/1.6 secondary; bar track 4px `rgba(255,255,255,.08)`, fill `linear-gradient(90deg,#a78bfa,#5eead4)`; count mono 11px. Hover: `translateY(-4px)`, border `rgba(167,139,250,.5)`, bg `rgba(22,24,36,.8)`, transition .25s |
| Verdict pills | OOM `rgba(251,113,133,.15)` / `#fb7185`; DELETED `rgba(255,255,255,.08)` / `#c3c9d6`; PROBE `rgba(251,191,36,.14)` / `#fbbf24`; IMAGE `rgba(96,165,250,.15)` / `#93c5fd`; ROLLOUT `rgba(167,139,250,.15)` / `#a78bfa` (not in Mockup, chosen); UNKNOWN and SILENT as DELETED |
| Steps | grid `repeat(auto-fit,minmax(260px,1fr))` gap 14; card padding 22, radius 16, gap 10; label mono 13px teal / violet / rose; h3 19px 600; text 15px/1.55 secondary |
| Footer | flex wrap, space-between, `padding-top 22px`, top border `.07`, mono 12px |

## Mockup deviations

| Mockup | App | Why |
| --- | --- | --- |
| Control heights 28 to 36px | Same look, 44 by 44px hit area through padding or an `::after` | Brief: 44px targets (Req 12.2) |
| Muted `#6b7385` small text | Secondary `#9aa3b5` | Brief: 4.5:1 (Req 12.3) |
| Hypothesis row `opacity .7` | 70% on pill border and fill only | Contrast |
| Unlit letters `.32` | Same | Decorative, exempt |
| Burn button on one card, none on rows | On every cited card and row | Evidence Challenge must be reachable from any item |
| "Try burning E001 →" | Next-action text | Req 10.6 of `morgue-ui` |
| `mark` without underline | Underline added | Req 7.9 of `morgue-ui` |
| HTML spans for the dial | SVG | Steering: board in SVG |
| Fourth timeline event with ID "—" | Only evidence-backed events | Evidence rules |
| Anchors for case cards, `#how`, `#cases` | Buttons and scroll | Hash routing |
| "Summon the answer" | Same text and accessible name | Label in name |
| Filter pressed buttons | Same, with counts in names | Accessibility |
| Phrase accent in claim text | Plain text | Not derivable from data |
| Home preview copy | Computed live from the classifier | README: real values only |

## Architecture

```mermaid
graph TD
  App --> Aurora
  App --> HomeScreen
  App --> IncidentPage
  HomeScreen --> HomeHeader
  HomeScreen --> Hero --> PreviewCard
  HomeScreen --> CaseGrid --> Drawer["Drawer (Case_Card)"]
  HomeScreen --> Steps
  HomeScreen --> HomeFooter
  IncidentPage --> IncidentHeader --> VerdictTile
  IncidentPage --> TimelineStrip
  IncidentPage --> Columns
  Columns --> EvidenceBoard --> FilterControl
  EvidenceBoard --> EvidenceCard
  EvidenceBoard --> GoneSection
  EvidenceBoard --> DissolveGhost
  Columns --> DialColumn --> QuestionPicker
  DialColumn --> OuijaBoard
  DialColumn --> ChangeSummary
  Columns --> Parchment --> ClaimRow
  Parchment --> CertaintyMeter
  Parchment --> CannotSeeList
  Parchment --> ProvenanceFooter
  IncidentPage --> ThreadOverlay
```

## Components and files

### Tokens, shell

- `src/styles/tokens.css`: custom properties from the measurements. `theme.css` imports it, sets body, headings, `mark`, `.visually-hidden`, `.hit`, focus ring and the reduced-motion block. Keyframes live in `src/styles/motion.css`.
- `Aurora.tsx`: `variant: "home" | "incident"`; two `aria-hidden` divs with the Mockup values. `App` renders it inside a root wrapper `position: relative; min-height: 100vh; overflow: hidden`.
- Buttons: `.btn`, `.btn--primary` (sweep), `.btn--ghost`. Glass: `.glass` with `@supports (backdrop-filter)`.
- `useReducedMotion()` uses `matchMedia`, subscribes to `change`, and returns false when `matchMedia` is missing (jsdom). Animated roots expose `data-motion="off"` when reduced motion applies, so tests can assert it.
- Hit areas: `.hit { position: relative; min-width: 44px; min-height: 44px }` for controls whose visible box is smaller, using `::after { content: ""; position: absolute; inset: -Npx }` to extend the target without changing the layout.

### Pure helpers (new files in `src/domain/`)

- `incidentTime.ts`: `{ kind: "died" | "captured"; iso: string }`. Rules in order: latest `terminated.finishedAt` from a `container_status` item (JSON parse in try/catch); else for a `pod_deleted` trigger the latest `lastTimestamp` of an event with reason `Killing`; else `collectedAt` as `captured`. `formatHm(iso)` returns UTC `HH:MM`, `formatHms` returns `HH:MM:SS`.
- `timeline.ts`: `timelineEvents(bundle): TimelineEvent[]` with `{ kind, evidenceId, at, label, quote }`.

| Kind | Source item | Time | Quote (substring of raw content) |
| --- | --- | --- | --- |
| rollout | `rollout`, newest ReplicaSet | `creationTimestamp` | `changeCause` value, else the timestamp |
| restart | `event` with reason `BackOff` | `lastTimestamp` | the `reason` value |
| termination | `container_status` | latest `terminated.finishedAt` of `state` and `lastState` | the `reason` value |
| deletion | `event` with reason `Killing` | `lastTimestamp` | the `reason` value |

  Field names confirmed in Task 4.1 against every file in `fixtures/captured/`, `fixtures/` and `public/data/bundles/`. Differences from the first draft: (1) `terminated` appears under `state` for `oom-ghost` and under `lastState` for the others, so both are read and the latest `finishedAt` wins; (2) a restart from `container_status` `restartCount` is not derived, because in every fixture a status with `restartCount` above 0 either has a termination event already or no `finishedAt` to give it a time; (3) `rollout` content is `{deployment, replicaSets[{name, revision, changeCause, creationTimestamp}]}`; (4) `image-ghost` has no `terminated` time, and `grimstone-deleted-pod` has no `container_status` and no `Killing` event, so both show "captured at". `incidentTime` also accepts the latest `Killing` event of a `pod_deleted` bundle as the time of death. The quote is always found with `content.indexOf` on the raw string. An event whose quote cannot be found is dropped. Events sort by time then ID.
- `caseStats.ts`: `caseStats(bundle) → { present, missing, redacted }`, `pickGrimstone(sortedBundles)`, `verdictTone(verdict)`.
- `evidenceSummary.ts`: one-line summary for rows. Event JSON gives `reason: message`; other JSON gives the first string field; else the first non-empty line, trimmed to 90 characters.
- `claimSource.ts`: `claimIdsCiting(claims, evidenceId)`, `citedIdSet(claims)`, `levelIndex(level)`.
- `previewSample.ts`: for one bundle, the classifier verdict, first claim, and for the first two evidence IDs cited by that claim the result of `burn` then `classifySafely` (verdict change, level change, or no change). Uses existing exports, changes none.

### Incident header and timeline

- `IncidentHeader.tsx`: breadcrumb bar, eyebrow, `h1`, chips, `VerdictTile`, hidden `<dl>`. `IncidentPage` owns the `restoreAll` handler. The `h1` text is "`<pod>` `<accent>`". The accessible name is therefore "payments-worker died at 09:44"; existing tests that match the pod name exactly change to a regular expression.
- `VerdictTile.tsx`: `classifySafely(working)`: word, and "`<level>` by `<id>`" from `claims[0]` and its first citation, else "no claim supported".
- `TimelineStrip.tsx`: `<ol aria-label="Timeline">`; each item has the dot, meta line and a button (the whole text) that calls `boardRef.focusCard(id)`; burned events show "burned".

### Evidence column

- `FilterControl.tsx`: three `aria-pressed` buttons, counts in the accessible names (for example "Cited, 2").
- `EvidenceCard.tsx` gains `variant?: "card" | "row"` (default `card`) and `citedBy?: string[]`. Card shows the flame button "Burn and ask again" with name "Burn and ask again, evidence `<id>`". Row shows "Burn" with name "Burn evidence `<id>`", the summary, the kind, and an expand disclosure. Row hover background is the Mockup's.
- `EvidenceBoard.tsx` gains `citedIds?: ReadonlySet<string>` and `claims?: Claim[]` (to compute `citedBy`). Groups: cited cards, rows, Gone. Burned rows keep `data-burned-id` and the classes `empty-grave empty-grave--burned`. Live items stay in a container with the class `evidence-cards`.
- Dissolve: `useLayoutEffect` stores each live element's rect on every render. When an ID leaves the live set and reduced motion is off, a ghost is rendered in an absolutely positioned layer over the column: `aria-hidden`, `inert`, no text children (label via `::before { content: attr(data-label) }`). Motion animates opacity, blur, `scaleY` and an ember-to-ash gradient over 600 ms, then removes the ghost, with a 700 ms timer as a safety net. The Gone row appears at the click.

### Dial

- `OuijaBoard.tsx` keeps props (`verdictWord`, `askCount`, `silent`) and exports, gains optional `summary?: string`.
- Layout: a 340px wrapper with CSS ring, disc and inner ring behind an SVG `viewBox="0 0 340 340"`. `buildLayout()` places letter `i` at `(170 + 140 sin θ, 170 − 140 cos θ)` with `θ = i · 360° / 26`. YES and NO are SVG text at the Mockup positions. The Lens is a `motion.g` with a 23px-radius circle (46px) and a blur glow filter. Rest point: the Lens centre at `(159, 329)`, from the Mockup offset (−11px, +159px) from the dial centre.
- Moves: `{ type: "spring", duration: step.delayMs / 1000, bounce: 0.25 }`, so the 2 s budget of `spellPath` holds.
- Idle float: CSS `float` on a wrapper while not spelling and not reduced.
- Status element `data-testid="ouija-text"`: instruction before the first ask, "The spirits are spelling…" while spelling, the word or the silent text after, with `data-state="idle" | "spelling" | "done"` selecting the size.
- Lit letters: letters of the spelled word get the `lit` class and teal colour after the spelling completes.

### Dial column (in `IncidentPage`)

- `QuestionPicker.tsx`: label "Ask the spirits", read-only input (`aria-readonly`, value = selected question), chips as a `fieldset` of radio inputs styled as chips (names `question-<bundleId>`, `data-testid="question-<i>"`), then the Summon button. Helper text says that the question is chosen from pre-computed ones.
- `ChangeSummary.tsx` as the Result_Ribbon: same props and strings. The ribbon shows the burned IDs tag (from a new optional `burnedIds` prop), the heading "What changed" (the focus target), lines, and `NEXT_ACTION_TEXT` (kept in the page).

### Answer column

- `Parchment.tsx` keeps props. Structure: `section aria-labelledby="parchment-heading"` with an `h2` that holds the visually hidden "The spirits answer" and the visible `RulesOnlyLabel` pill when `answer.rulesOnly`. Then `AnswerCard`, "Supporting facts", `CannotSeeList`, `ProvenanceFooter`.
- `ClaimRow.tsx` gets `variant?: "headline" | "fact"`. One component owns the select button and chips. The chip is `"<id> “<quote>”"`. A burned chip is `"<id> burned"`.
- `CertaintyMeter.tsx`: `role="img"`, `aria-label="certainty: <level>"`, three segments animated with Motion (`scaleX`), instant when reduced.
- `LevelBadge.tsx` keeps icons and text. Classes give the Mockup pill styles.

### Threads

`ThreadOverlay.tsx` renders inside a `position: relative` wrapper around the columns. Anchors by `[data-claim-id]` and `[data-evidence-id]`. Paths are cubic Béziers from the claim's left edge to each card's right edge. Recomputed on resize, throttled scroll and a `ResizeObserver`. `motion.path` animates `pathLength` over 0.3 s. Missing anchors are skipped. `aria-hidden`, `pointer-events: none`.

### Home

- `HomeScreen.tsx` keeps its no-props contract and renders `HomeHeader`, hero, `PreviewCard`, case grid, steps, footer. The `h1` is the tagline with `{" "}` before the `<br />`, `tabIndex={-1}`. `useRef` handles for the section headings; scroll helper respects reduced motion.
- `Drawer.tsx` keeps its native button, `drawer-pod`, `dl` of Namespace, Trigger, Verdict, Collected (visually arranged as the Mockup), and the "could not be classified" note. It gains optional `index`, `featured` props.
- `PreviewCard.tsx`: mini dial (CSS ring plus verdict text, `aria-hidden` for the ring), data from `previewSample`.

## Correctness properties

1. **Timeline events are quoted verbatim from existing evidence.** For any synthetic bundle, every event has an `evidenceId` in the bundle and a `quote` that occurs in that item's content. (Req 4.3, 14.4)
2. **The timeline never fails on malformed content.** For arbitrary content strings, `timelineEvents` returns an array. (Req 4.6, 4.8)
3. **Exactly one source label.** For any `AnswerView` from `fromPrecomputed` or `fromFindings`, `Parchment` shows the Rules_Only_Label or the pre-computed provenance, never both. (Req 8.10, 8.11, 9.1, 9.5, 14.5)
4. **Dial letters sit on one circle, in order.** The 26 points are distinct, at distance 140 from the centre, and their angles increase clockwise from A. (Req 7.3, 14.6)
5. **Spelling stays within the budget.** The durations passed to Motion sum to at most 2000 ms for any word of 1 to 12 letters. (Req 7.4)
6. **Meter reflects the level.** For each level the meter fills `levelIndex + 1` segments and names the level. (Req 8.3)
7. **Filters never change challenge state.** (Req 6.2)
8. **The Evidence Challenge is unchanged.** Existing domain and property tests run unchanged. (Req 13.2)

## Error handling

| Situation | Behaviour |
| --- | --- |
| Google Fonts request fails | Fallback fonts render |
| `matchMedia` missing | `useReducedMotion` returns false; tests stub it |
| Evidence content is not JSON | Timeline and summary helpers skip it |
| Thread anchor missing | Thread skipped |
| No death time in evidence | "captured at" |
| No Grimstone bundle | Button opens the first case |
| Preview cannot be computed | Card says so |
| Dissolve rect missing | No ghost; state change is unaffected |

## Testing strategy

Vitest with React Testing Library; fast-check for the properties; `css: false` stays, so CSS is covered by a stylesheet test (rules exist) plus a manual browser check against the Mockup.

### Test changes (existing tests that assert something this redesign changes)

| Test file | Change | Reason |
| --- | --- | --- |
| `IncidentPage.test.tsx`, `.challenge`, `.claimSelection`, `.summary`, `OuijaBoard.test.tsx` | Button name `"Ask the spirits"` becomes `"Summon the answer"`; instruction text follows `INSTRUCTION_TEXT` | Summon label |
| `IncidentPage.challenge`, `.summary`, `IncidentPage.test`, `EvidenceBoard.test` | Burn lookups use a shared `burnButton(id)` helper matching both accessible names | Burn names |
| `IncidentPage.challenge.test.tsx` (about lines 130-160) | Grave-position assertions become "in Gone, not in live list" | Gone section |
| `IncidentPage.challenge`, `IncidentPage.test` | `/rules only/` becomes `/rules only/i` | "Rules only" label |
| `IncidentPage.test.tsx` (about line 126) | Heading "The spirits cannot see:" becomes "The spirits can't see"; the empty sentence stays | Req 8.9 |
| `OuijaBoard.test.tsx` | Digits and GOODBYE assertion becomes 26 letters, YES, NO; status assertions follow the new structure | Req 7.3 |
| `IncidentPage.claimSelection.test.tsx` (lines ~196-198) | Chip lookup `name: "E010"` becomes `name: /^E010/` | Chip text includes the quote |
| `HomeScreen.test.tsx` | `h1` assertions: home `h1` is the tagline; incident `h1` name matches `new RegExp(pod.name)`; step texts follow the Mockup; "Back to the morgue" link lookups use `/back to the morgue/i` on the incident page | Hero, title, breadcrumb |
| `EvidenceBoard.test.tsx` | Burn buttons on cards and rows | Burn names |

All other existing tests stay unchanged and must pass.

### New tests

`styles/tokens.test.ts`, `styles/a11y.css.test.ts`, `hooks/useReducedMotion.test.ts`, `domain/*.test.ts` and properties for the new helpers, and component tests for each new component and for the redesigned `EvidenceBoard`, `OuijaBoard`, `Parchment`, `IncidentPage`, `HomeScreen`. Reduced motion has a test per animated element (`data-motion="off"` and the final state).

### Manual verification (final task)

The Mockup cannot be rendered here (its `support.js` is missing), so fidelity is audited by comparing the CSS against the measurements tables above, value by value, and the audit is recorded. If a browser is available, the app is also checked at 1440×900 and 390×844 for focus ring, hit areas, contrast and reduced motion. Results go in `docs/kiro-journal.md`.

## Audit results (Task 16.2)

Method: every row of the "Mockup measurements" tables was compared with `styles/tokens.css`, `theme.css`, `motion.css`, `App.css` and the component CSS, and the values were re-read from `docs/mockup/incident.dc.html` and `home.dc.html` (inline styles). The Mockup was not rendered, so this is a source comparison, not a pixel comparison. No browser check was done.

### Result

All rows match the Mockup except the items below. Tokens, keyframes (duration, easing, offsets), aurora geometry, page containers, header bar, title block, verdict tile, timeline (including the 10px dot with `0 0 12px` glow, set inline in `TimelineStrip.tsx`), columns, evidence panel and cards, question input and chips, dial geometry (340px set inline in `OuijaBoard.tsx`, ring, disc, inner ring at `inset 46px`, 140px radius, 14px letters, centre text), Summon button, ribbon, answer card, meter, supporting facts, can't-see panel, provenance, and all home rows (header, hero, preview card, case cards, verdict pills, steps, footer) carry the Mockup values.

### Fixed in this task (CSS only)

| Item | Was | Now (Mockup) |
| --- | --- | --- |
| Level pill text | uppercase with `letter-spacing .04em` | Capitalised, no letter spacing ("Probable") |
| Headline level pill | `min-width 82px` | None. The 82px minimum belongs to the supporting-fact pill only |
| Home preview pill | 11px, `padding 3px 8px`, `min-width 82px` | 12px, `padding 3px 10px`, no minimum |
| Lens float | `translateY(-8px)` | `-3.7px` (the Mockup moves 8% of the 46px lens) |
| Certainty labels | All left-aligned in three grid cells | Left, centre, right, as the Mockup's `space-between` |
| NO on the dial | `--muted` (`#6b7385`, 3.9:1) | `--text-2`. This is the listed "muted small text" deviation, which had not been applied here |

### Deliberate differences (already in "Mockup deviations")

44px hit areas (`.hit`, `min-height` on nav links), secondary instead of muted small text, hypothesis opacity on pill only, `mark` underline, burn buttons on every card and row, SVG dial, only evidence-backed timeline events, buttons instead of anchors, computed preview copy.

### Remaining differences

| # | Difference | Mockup | App | Status |
| --- | --- | --- | --- | --- |
| 1 | YES and NO position | HTML `top 24%`, centred, `gap 40px` | Fixed x positions in SVG | Known, accepted |
| 2 | Glow on lens and lit letters | `box-shadow 0 0 24px` (lens), `text-shadow 0 0 12px` (letters) | `drop-shadow` filter (12px on lens, 6px on letters), because the elements are SVG | Known, accepted. The letter glow is half the radius and looks slightly weaker |
| 3 | Home preview question line | "Was release v2.4.0 responsible?" above the result | Omitted; the card shows "The first claim" instead | Known. The line would need a question per case. Preview data is computed, not authored |
| 4 | Home caption "captured from a live kind cluster" | Literal Mockup text | Same text, built from the case count (`HomeScreen.tsx` line ~108, asserted in `HomeScreen.redesign.test.tsx` line ~135) | **Flagged, see below** |
| 5 | Float keyframe form | `translate(-50%,-50%)` to `(-50%,-58%)` on an absolutely positioned div | `translateY(0)` to `-3.7px` on an SVG group, same distance | Equivalent travel, different form |
| 6 | Cited card ring | Only the `pulse` animation draws it, so it disappears with reduced motion | Static `0 0 0 1px .45` ring plus `pulse` | Intentional: cited state stays visible without motion. Add to the deviations table if kept |
| 7 | Citation chip size | No border | `1px transparent` border so the burned (dashed) chip does not shift | Chip is 2px larger in each axis |
| 8 | Supporting fact rows | No padding or border | `padding 8px`, transparent border, selected state border and tint | Needed for claim selection (Req 7), not in the Mockup |
| 9 | Meter labels | `space-between` | Left, centre, right inside a 3-column grid | Same look at normal widths; slightly different at very narrow widths |
| 10 | Result ribbon layout | One row: tag, text (`flex 1 1 200px`), next action | Column of heading, lines and next action | The ribbon holds several change lines, so the single row does not fit |
| 11 | Evidence row structure | One flex row with ID, text, kind | A toggle button holding ID, summary and kind, and a separate Burn button | Needed for expand and burn |
| 12 | Small controls | Filter options and chips are 28 to 32px high, as in the Mockup | The 44px target comes from the `.hit` class, not from CSS height | Matches the 44px deviation; not verifiable without a browser |
| 13 | CSS source order | `.hero__primary` (50px), `.incident-bar` (radius 14, bg .6) and `.incident-bar__restore` beat `.btn` and `.glass` | `main.tsx` imported `App` before `theme.css`, so `theme.css` came last and won ties | Fixed: `theme.css` is now the first import in `main.tsx`. Not confirmed in a browser |
| 14 | Preview burn arrow | `#6b7385` | Inherits `#c3c9d6`; repo tests forbid `--muted` as a text colour | Accepted (muted small text deviation) |

### Flag: home caption "captured from a live kind cluster"

The caption misleads. The hosted app is static and replays bundles from `public/data/bundles`. Those bundles were written by the collector against a local kind cluster that ran synthetic workloads from `demo/` (`cluster` is `kind-spectral-evidence`, namespaces `haunted` and `tenant-ravenbank`), and the journal states the fixtures are synthetic. "Live" suggests the page reads a running cluster, and "captured" alone does not say the workloads are demo data. Suggested wording: "`N cases · captured from a local kind demo cluster`" or "`N synthetic demo cases`". It was not changed here, because it needs a product decision and a one-line edit in `HomeScreen.tsx` and `HomeScreen.redesign.test.tsx`.

### Not verified

Rendering, focus ring, contrast of rendered text, 44px hit areas and reduced motion in a browser (Task 16 manual check). Font loading (Geist, Geist Mono, Instrument Serif) was not checked. The `float` and glow differences above can only be judged visually.
