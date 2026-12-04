# Design Document

## Overview

This is a restyle of `apps/morgue`: new Séance surfaces (tokens, type, background, paper, wood,
wax), new interaction choreography (burn, spell, threads), and a new mobile layout. It touches no
domain logic, no hook behaviour, and no file under `packages/*`.

The current app already separates presentation from logic correctly:

- `src/domain/*` computes every fact shown on screen (verdict, stats, timeline, excerpts,
  teaser lines, preset questions, the Evidence Challenge reducer).
- `src/hooks/useIncidentState.ts` and `useReducedMotion.ts` own all stateful behaviour.
- Components read those facts and render them.

The restyle changes what components render and how they are styled. It does not change any
function signature in `src/domain` or `src/hooks`, and it does not change `useIncidentState`'s
state machine, caching or the Evidence Challenge contract in `src/domain/challenge.ts`. Every
`AnswerIndex`/`PrecomputedAnswer` read still goes through the existing `DataLoader` and
`useMorgueData()`.

Because this is a restyle, most of this document maps each visual block in `docs/mockup-v2/*.dc.html`
to the existing component (or hook, or domain module) that already produces its data, and names
the small number of new presentational components the mockup needs that have no current
equivalent. Section "Component mapping" is the core of the design; everything else (tokens, motion,
layout, a11y, testing) exists to support it.

## Architecture

```mermaid
flowchart TB
    subgraph Unchanged["Unchanged: packages/*, src/domain/*, src/hooks/*"]
        schema["@spectral/schema"]
        classifier["@spectral/classifier"]
        domain["src/domain (caseStats, timeline, challenge, liveVerdict,\nincidentTime, dialFont, excerpt, quoteMark, claimSource,\nclaimSelection, changeSummary, presetQuestions, previewSample,\nspelling, verdictClaim, route, time)"]
        hooks["src/hooks (useIncidentState, useHashRoute, useReducedMotion)"]
    end

    subgraph Restyled["Restyled: src/components/*, src/styles/*"]
        tokens["styles/tokens.css + theme.css + motion.css"]
        home["HomeHeader, HomeScreen, Drawer, PreviewCard"]
        incident["IncidentHeader, VerdictTile, TimelineStrip"]
        evidence["EvidenceBoard, EvidenceCard, FilterControl, EmptyGrave, Parchment-side quote marking"]
        board["OuijaBoard (+ new QuestionPicker look), new SpiritDialSvg pieces"]
        answer["Parchment, ClaimRow, CertaintyMeter, LevelBadge, CannotSeeList, ProvenanceFooter"]
        threads["ThreadOverlay"]
        new["New: BurnFx (ember/ash overlay), ToeTag (wrap of Drawer's tag), WoodPanel helpers via CSS only"]
    end

    schema --> domain
    classifier --> domain
    domain --> hooks
    hooks --> incident
    hooks --> evidence
    hooks --> board
    hooks --> answer
    domain --> home
    domain --> incident
    domain --> evidence
    domain --> board
    domain --> answer
    tokens --> Restyled
```

No arrows cross from `Restyled` back into `Unchanged`: components keep calling the same hooks and
domain functions with the same arguments: they just render different markup and classes.

## Token / CSS file layout

Three files under `apps/morgue/src/styles/`, loaded in this order from `theme.css` (unchanged
import chain: `main.tsx` imports `theme.css`, which `@import`s the other two):

```
tokens.css   -- custom properties only. No selectors other than :root.
theme.css    -- global element rules, .btn, .glass, .hit, :focus-visible, the reduced-motion block.
motion.css   -- @keyframes only.
```

### `tokens.css`

Replaces the current teal/violet/rose palette with the Séance palette from Requirement 2. Every
token keeps its old *role* (so component CSS that already says `var(--text)`, `var(--teal)`, etc.
continues to resolve, see "Token renaming strategy" below) but a new value:

```css
:root {
  color-scheme: dark;

  /* Surfaces */
  --bg: #0B0908;
  --bg-radial-top: #22170F;
  --panel-top: #17110D;
  --panel-bottom: #120D0A;
  --line: #2A211A;

  /* Text on dark */
  --bone: #E9DFC9;
  --bone-hi: #F1E8D4;
  --muted: #B8AC95;

  /* Paper */
  --paper: #E8DCC0;
  --paper-hi: #EFE4CB;
  --paper-lo: #DCC9A3;
  --tag: #D9C9A3;
  --ink: #2A1F17;

  /* The next thing to click */
  --amber: #F2B35A;

  /* Spirits */
  --mint: #9FF2CF;
  --mint-hl-bg: #CDEBD9;
  --mint-hl-fg: #143A2A;
  --mint-line: #2F6B50;

  /* Burning / verdict */
  --ember: #FF6A4D;
  --ember-ink: #8E1F19;

  --hit: 44px;
  --focus-ring: var(--amber);
  --radius-panel: 6px;

  --font-caps: Cinzel, Georgia, serif;
  --font-accent: "IM Fell English", Georgia, serif;
  --font-ui: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
```

#### Token renaming strategy

`tokens.test.ts` (a Visual_Test) asserts specific token names and hex values that belong to the old
palette (`--teal`, `--violet`, `--rose`, `--glass`, `--font-ui: Geist, ...`, contrast ratios against
`--bg: #07080c`). Requirement 1.5 says a Visual_Test's assertions may change only to cover the new
tokens/markup/classes. Requirement 2 and 20.1 task 1 require the new token names and values above.
So `tokens.test.ts` is rewritten in task 1 to assert the Requirement 2 token names, new hex values,
and WCAG ratios against `--bg: #0B0908` (contrast numbers computed below). No other component CSS
file is touched in task 1; tasks 2 onward replace `var(--teal)` etc. with the new names
(`var(--mint)`, `var(--amber)`, ...) file by file as each area is restyled, so a `grep` for the old
names in `src/components/*.css` returns nothing once all delivery-order tasks are done. `--glass`/
`--glass-solid`/`--glass-border` are dropped: paper and panel surfaces are opaque per the mockup
(Requirement 2.1 "panel", no translucency requirement survives), and `.glass` utility class in
`theme.css` is replaced by `.panel` (opaque gradient) used by non-paper dark surfaces (header,
timeline, dial column, VerdictTile, "What changed").

Contrast check (WCAG, text vs backgrounds used in this design; computed with the standard relative
luminance formula):

| Pair | Ratio |
|---|---|
| `--bone` #E9DFC9 on `--bg` #0B0908 | 15.0:1 |
| `--muted` #B8AC95 on `--bg` | 8.9:1 |
| `--muted` on `--panel-top` #17110D | 8.3:1 |
| `--amber` #F2B35A on `--bg` | 10.8:1 |
| `--mint` #9FF2CF on `--bg` | 15.2:1 |
| `--ember` #FF6A4D on `--bg` | 7.0:1 |
| `--ink` #2A1F17 on `--paper` #E8DCC0 | 11.8:1 |
| `--ember-ink` #8E1F19 on `--tag` #D9C9A3 | 5.4:1 |
| `--mint-hl-fg` #143A2A on `--mint-hl-bg` #CDEBD9 | 9.9:1 |

All pass 4.5:1 for body text (Requirement 14.3). `tokens.test.ts` asserts these pairs the way the
current file asserts the old ones (same `parseColour`/`luminance`/`ratio` helpers, new pairs and
numbers).

### `theme.css`

Keeps its structure (box-sizing reset, `body`, heading defaults, `button`/`input` font reset,
`code`/`pre`/mono rule, `a`/`a:hover`, `mark`, `.visually-hidden`, `:focus-visible`, `.hit::after`,
`.btn`/`.btn--primary`/`.btn--ghost`, the `prefers-reduced-motion` block) with these content
changes:

- `html`/`body` background becomes the radial gradient from Requirement 2.1/3.5:
  `background: radial-gradient(ellipse 70% 50% at 50% 18%, var(--bg-radial-top) 0%, var(--bg) 70%);`
  plus a fixed edge vignette layer (a pseudo-element on `body`, since the mockup draws it as an
  absolutely positioned overlay per page; doing it once on `body` with `background-attachment: fixed`
  satisfies "every page" in Requirement 3.5 without per-page markup).
- `h1`–`h4` use `var(--font-accent)` (IM Fell English) per Requirement 3.3, weight 400.
- `.btn--primary` drops the teal/violet sweep gradient and becomes solid `--amber` with `--ink`-dark
  text (`#1A0F06`, the mockup's button ink), no `animation: sweep` (Requirement 2.4: amber is the
  single "next action" colour, not an animated gradient). The `sweep` keyframe stays defined in
  `motion.css` but unused, so a later removal is optional; `a11y.css.test.ts`'s "every animation
  names a defined keyframe" check still passes because nothing references `sweep` once `.btn--primary`
  stops using it — so task 1 also removes the `animation: sweep` declaration together with the
  rewrite (the keyframe definition itself may stay dead per "no runtime dependency" scope, but the test
  that checks `cssOnly` list in `reducedMotion.matrix.test.tsx` names `.btn--primary` with `sweep`:
  that assertion moves to task 11 with the rest of the reduced-motion matrix rewrite).
- `:focus-visible` outline uses `var(--focus-ring)` (now amber) at 2px, unchanged otherwise.
- `.glass` is renamed `.panel`: opaque `linear-gradient(180deg, var(--panel-top), var(--panel-bottom))`
  with `1px solid var(--line)`, no `backdrop-filter`.
- A new `.paper` utility: `background: radial-gradient(ellipse at 25% 15%, var(--paper-hi), var(--paper-lo) 90%); color: var(--ink); border-radius: 3px;` for every Paper_Card that does not need its own
  one-off background (evidence cards, answer card, toe tags, supporting-fact rows, preview card).

### `motion.css`

Replaces the seven existing keyframes with the Séance set, keeping the same "one file, pure CSS
keyframes" contract (Requirement 17.1):

```css
@keyframes flicker { /* candle/flame: irregular stepped opacity, ~180ms steps */ }
@keyframes sway { /* toe tag / planchette idle sway, ±angle */ }
@keyframes drift-a { /* fog layer A, translateX + opacity, 9s */ }
@keyframes drift-b { /* fog layer B, opposite phase */ }
@keyframes mote-rise { /* dust mote, translateY + opacity, 9s, staggered via animation-delay */ }
@keyframes pulse-amber { /* header glow, live dot ring, timeline amber dot */ }
@keyframes pulse-mint { /* live dot core, cited-card glow */ }
@keyframes spin-slow { /* unused by default; kept only if a ring motif survives review (board has none) */ }
@keyframes rise { /* kept: home hero entrance, unchanged semantics */ }
@keyframes thread-draw { /* stroke-dashoffset 1400 -> 0, used as a named animation only under reduced-motion exemptions; the live path uses Motion (JS) per Req 16.7, so this keyframe backs the *CSS fallback* used only if Motion's spring is unavailable in a test environment — in practice ThreadOverlay keeps using `motion/react`, so this keyframe is unused and is dropped instead. */
```

Concretely `motion.css` defines: `flicker`, `sway`, `drift-a`, `drift-b`, `mote-rise`,
`pulse-amber`, `pulse-mint`, `rise`. `spin` is dropped (the new board has no spinning ring:
Requirement 9.3 draws a static wood board, not a conic gradient). `aurora`/`aurora-home`/`lit`/`sweep`
are dropped with the Aurora component's CSS usage (Aurora stops rendering per Requirement 3.6, see
below) and the primary-button sweep. `a11y.css.test.ts`'s "defines every keyframe from the mockup"
test is rewritten in task 1 to list the new keyframe names, and its "covers every keyframe... with
the reduced-motion block" test keeps working unmodified in structure (it scans whatever is defined).

## Components and Interfaces

### Component mapping

Every block in `docs/mockup-v2/*.dc.html` maps to one real component. "New" means no existing
component renders this block today.

| Mockup block (`.dc.html`) | Existing component | Change | New component? |
|---|---|---|---|
| Header crumb + "rules running" pill + Restore all (`Seance.dc.html` `<header>`) | `IncidentHeader.tsx` | Re-skin only: breadcrumb uses `var(--font-accent)` for the brand, live pill becomes the toe-tag-free mint pill, Restore all becomes the amber outline button of Req 6.3/6.4 | No |
| Case eyebrow + h1 + "died at" + 3 chips (`Seance.dc.html` case-title section) | `IncidentHeader.tsx` | Chips become the clipped toe-tag shape (`clip-path: polygon(...)`) in `--tag`/`--ember-ink`; eyebrow in Cinzel | No |
| Rules verdict tile (`Seance.dc.html` "Rules verdict" section) | `VerdictTile.tsx` | Re-skin: double ember border via `box-shadow` + `outline`, Cinzel ember word, line rendered by the new `verdictLabel` as `"<level> · <id>"` (see "Verdict-from-trigger wording" below; `verdictLine` is not changed) | No |
| Timeline strip (`Seance.dc.html` "Timeline" section) | `TimelineStrip.tsx` | Re-skin: `repeating-linear-gradient` paper-grain background, burned item gets dashed ember rule + "burned" chip (already renders "burned" text today; only the visual treatment changes) | No |
| Evidence column heading + filter tabs (`Seance.dc.html` `.se-ev` head) | `EvidenceBoard.tsx` head + `FilterControl.tsx` | Re-skin only, same `aria-pressed` tabs | No |
| Cited evidence card (`Seance.dc.html` cited `<article>`) | `EvidenceCard.tsx` (variant `"card"`) | Re-skin to Paper_Card with red pin (`::before` or an absolutely positioned `<span>`), dashed inset `<pre>`, ember "Burn and ask again" outline button; quote highlighting logic unchanged (`markSegments`, `quote-cited`/`<mark>`) | No |
| "NOT CITED" compact row (`Seance.dc.html` `others` list) | `EvidenceCard.tsx` (variant `"row"`) | Re-skin only | No |
| "Gone n" section (`Seance.dc.html` `gone` section, `BurnPaper.dc.html` panel IV) | `EvidenceBoard.tsx`'s Gone block + `EmptyGrave.tsx` | Re-skin: burned rows get the ember-left clip-path tag shape and "burned" chip; missing rows get dashed border | No |
| Burn ember/ash sequence (`BurnPaper.dc.html` all 4 panels) | `EvidenceBoard.tsx`'s existing `motion.div` dissolve ghost | **Extend**, not new: the ghost already exists as a text-free decorative overlay timed to the DOM removal. Its `initial`/`animate` keyframes change from amber→rose→grey to the four-stage ember ring → ash → collapse of Requirement 12.2 (0/380/760/1100ms), authored as a small internal helper `src/components/BurnFx.tsx` so the four-stage timeline has one named, testable place | **Yes: `BurnFx.tsx`** (internal to EvidenceBoard, not a new top-level feature; see below) |
| Ask the spirits / board (`Board.dc.html`, `BoardStates.dc.html`) | `QuestionPicker.tsx` + `OuijaBoard.tsx` | `QuestionPicker` re-skinned to read-only input + chips (same props/behaviour). `OuijaBoard` re-skinned from the CSS conic dial to an SVG wood board with grain, YES/NO glyphs, two-row arched alphabet, digits, GOOD BYE, brass planchette; internal geometry (`buildLayout`, `DIAL_RADIUS`, `lensMove`, `spellPath`) is **unchanged** — see "Spelling/burn state machine" below | No (the arched two-row letters, YES/NO glyphs, digits and GOOD BYE text are new *SVG content* inside the existing `OuijaBoard.tsx`, not a new component, because the component's props, exported constants and test IDs must stay) |
| "What changed" panel (`Seance.dc.html` chg section) | `ChangeSummary.tsx` | Re-skin: double ember border, ember "<id> burned" line | No |
| Answer card header (threads toggle + level pill) (`Seance.dc.html` `.se-ans` article head) | `Parchment.tsx` header + `ClaimRow.tsx` headline variant | Re-skin only; `aria-pressed` threads toggle keeps its existing click handler (`inc.toggle`... actually the toggle in the mockup is a *view-only* "show/hide threads" switch distinct from claim selection — see "Threads toggle vs claim selection" note below) | No |
| Answer text + certainty meter (`Seance.dc.html` `<p>{{ans.text}}</p>` + meter) | `ClaimRow.tsx` (headline) + `CertaintyMeter.tsx` | Re-skin: IM Fell English 21px text, three-segment meter in ink/amber-adjacent fills matching Req 10.5 (hypothesis dashed, probable, confirmed, 300ms transition — already implemented via CSS `transition: background-color 0.4s`; table says 300ms, see below) | No |
| Citation chips with quotes (`Seance.dc.html` `.ans.cites` buttons) | `ClaimRow.tsx` → `Citations` sub-component | Re-skin: mono on mint tint `background: var(--mint-hl-bg)`-adjacent (a lighter mint wash, not the selection colour, so selected vs unselected stays distinct — see Parchment.css change) | No |
| Supporting facts (`Seance.dc.html` facts section) | `Parchment.tsx` "Supporting facts" block + `ClaimRow.tsx` (supporting variant) | Re-skin: each fact becomes its own Paper_Card row, not a single boxed list | No |
| "The spirits can't see" (`Seance.dc.html` blind section) | `CannotSeeList.tsx` | Re-skin: dashed box, eye-off icon (inline SVG, decorative, `aria-hidden`) | No |
| Provenance line (`Seance.dc.html` `prov` paragraph) | `ProvenanceFooter.tsx` | Re-skin only (mono, muted) | No |
| Threads SVG (`Seance.dc.html` thread paths) | `ThreadOverlay.tsx` | Re-skin: `stroke: var(--mint)`, `filter: drop-shadow(...)`, end dots now real `<circle>` elements the component already lacks — **add** end-dot rendering (Requirement 13.8/16.7's "fade in the end dots") since today's overlay draws paths only | No (extends existing component's render, no prop/behaviour change to its public `ThreadOverlayProps`) |
| Home header (logo, "How it works", "Cases", GitHub) (`Morgue.dc.html` `<nav>`) | `HomeHeader.tsx` | Re-skin: wax-drop-with-mint-eye logo SVG replaces the conic gradient div | No |
| Hero (eyebrow pill, headline, flame line, CTAs) (`Morgue.dc.html` hero) | `HomeScreen.tsx` hero block | Re-skin: `.hero__badge` becomes the wax-sealed pill, `.accent` flame line gets the `flicker` text-shadow animation (Req 15.4), buttons become amber-filled / outline per Req 5.3 | No |
| Hero preview card (mini board + answer card + teaser lines) (`Morgue.dc.html` "Sample case preview") | `PreviewCard.tsx` | Re-skin: `.preview__dial` becomes a wood-grain mini board with a mini planchette hopping the real verdict word's letters (already computed by `previewSample`/`dialFontSize`); `.preview__burns` list becomes the Teaser_Line list — **the teaser line text format changes** from `"<id> → <effect text>"` to `"Burn <id> → <VERDICT> · <level>"` per Requirement 4.6, which is a template change inside `PreviewCard.tsx`, not a `previewSample` change (see "Teaser-line derivation" below) | No |
| Drawers grid (`Morgue.dc.html` `cases` section) | `Drawer.tsx` | Re-skin: becomes a hanging toe tag (handle bar + hole + rotation on hover/focus, clip-path tag shape, red verdict stamp) instead of a flat card; `verdictTone` (colour-only today) must gain a non-colour cue — the stamp's text *is* the verdict, so Requirement 14.4 is already satisfied by rendering `findings.verdict` as visible text inside the stamp (it already is) | No |
| "How it works" panels (`Morgue.dc.html` `how` section) | `HomeScreen.tsx` steps block | Re-skin: framed wood panels with Roman-numeral + Arabic labels ("I · 01") instead of the flat `.step` card | No |
| Home footer | `HomeScreen.tsx` footer | Re-skin only | No |
| Fog layers, dust motes, cursor light (`Morgue.dc.html` `motes`, `light`, `fog`/`fog2`) | **New**: no current component renders ambient fog/motes; `Aurora.tsx` is the closest existing decorative layer but Requirement 3.6 retires it | **Yes: `AmbientFog.tsx`, `DustMotes.tsx`** (see below) — or see "pointer light" note: the pointer light is CSS-custom-property driven from `HomeScreen.tsx` itself, not a separate component |
| Featured toe tag swing, mini-board spelling, drawer hover tilt | `PreviewCard.tsx` / `Drawer.tsx` (above) | Covered by their re-skins | No |

### New components

Four small presentational components have no current equivalent. Each is added under
`apps/morgue/src/components` with a co-located test, per the decision in requirements.md.

1. **`BurnFx.tsx`** — Internal helper extracted from `EvidenceBoard.tsx`'s existing dissolve-ghost
   code. It owns the 4-stage timeline (Requirement 12.2) as pure data (`BURN_STAGE_MS = [0, 380,
   760, 1100]`) and renders the ember ring + rising sparks + ash wash overlay for one card or row.
   `EvidenceBoard.tsx` keeps its existing ghost-tracking logic (position capture via
   `getBoundingClientRect`, the `ghosts` state array, the `DISSOLVE_SAFETY_MS` timer) and swaps its
   inline `motion.div` for `<BurnFx stage={...} kind="card" />`. No change to `EvidenceBoardProps`,
   `EvidenceBoardHandle`, or any exported constant other than updating `DISSOLVE_MS` from 600 to
   1100 (Requirement 12.2's four timestamps span 1100ms total, replacing the old 600ms budget) —
   this constant is read only inside `EvidenceBoard.tsx` and its own test, so no other file needs
   updating for the rename.
2. **`AmbientFog.tsx`** — Two blurred, `aria-hidden` fog layers for the Home_Page, each animated by
   the `drift-a`/`drift-b` keyframes (opacity 0.7–1, ±6–8% translateX, 9s). Props: none (it reads
   `useReducedMotion()` itself and sets `data-motion`). Mounted once inside `HomeScreen.tsx`.
3. **`DustMotes.tsx`** — Fourteen `aria-hidden` motes (every fifth mint-coloured), each a `<span>`
   with `animation: mote-rise` and a per-index `animationDelay` for staggering, matching
   Requirement 15.6. Props: none. Mounted once inside `HomeScreen.tsx`.
4. **`ToeTag.tsx`** — A reusable clipped-tag `<span>`/`<div>` (the polygon clip-path shape with a
   punched hole) used by `IncidentHeader.tsx`'s three case-fact chips, `Drawer.tsx`'s hanging tag,
   and the "Gone" burned-row tag. Extracting the shape once avoids repeating the `clip-path` value
   in four CSS files and gives one place to test the shape's non-colour cue (the hole + rotation,
   not just colour). Props: `{ tone: "ember" | "mint" | "plain"; rotate?: number; children:
   ReactNode }`.

No other new component is needed: the pointer-light radial gradient of Requirement 15.1 is four
lines inside `HomeScreen.tsx`'s existing mouse-move handler (already present as `.home`'s
`onMouseMove`-equivalent is currently absent in code — it is added directly to `HomeScreen.tsx`,
not a new component, because it only ever renders one `<div aria-hidden>` whose `background` custom
property changes).

### New component interfaces

```ts
// src/components/BurnFx.tsx
export interface BurnFxProps {
  /** 0 = intact, 1 = ember ring, 2 = ash/grey, 3 = collapsed. Mirrors EvidenceBoard's existing bp state. */
  stage: 0 | 1 | 2 | 3;
  kind: "card" | "row";
}
export function BurnFx(props: BurnFxProps): JSX.Element;

// src/components/AmbientFog.tsx
export function AmbientFog(): JSX.Element; // no props; reads useReducedMotion() itself

// src/components/DustMotes.tsx
export function DustMotes(): JSX.Element; // no props; reads useReducedMotion() itself

// src/components/ToeTag.tsx
export interface ToeTagProps {
  tone: "ember" | "mint" | "plain";
  rotate?: number;
  children: ReactNode;
}
export function ToeTag(props: ToeTagProps): JSX.Element;

// src/hooks/useHoverCapable.ts (new file; useReducedMotion.ts itself is unchanged)
export function useHoverCapable(): boolean;

// src/hooks/useDocumentHidden.ts (new file)
export function useDocumentHidden(): boolean;

// src/domain/teaserLines.ts (new file)
export interface TeaserLine { evidenceId: string; verdict: string; level: ClaimLevel | null; }
export function teaserLines(
  index: AnswerIndex,
  bundleId: string,
  answerByFile: (file: string) => PrecomputedAnswer | undefined,
  extraEvidenceId: string,
): TeaserLine[];
export function formatTeaserLine(line: TeaserLine): string;
```

### Changed existing interfaces

```ts
// src/domain/verdictClaim.ts — UNCHANGED. verdictLine keeps its signature and its "<level> by <id>" output.

// src/domain/verdictLabel.ts — NEW file; imports verdictClaim, edits nothing in it
export function isTriggerOnly(verdict: string, claims: readonly Claim[]): boolean;
export function verdictLabel(verdict: string, claims: readonly Claim[], trigger: string): string;

// src/components/EvidenceBoard.tsx — constant rename, no prop/behaviour change
export const DISSOLVE_MS = 1100; // was 600
```

## Spelling/burn state machine (unchanged hooks, re-skinned board)

Requirement 1.1 requires every hook to keep its behaviour. The design keeps three pieces of
existing logic completely unchanged and reads them from the restyled `OuijaBoard.tsx`:

- **`src/domain/spelling.ts`**: `spellPath(word)` (one step per letter, evenly paced within
  `SPELLING_BUDGET_MS`) and `verdictWord(answer)` (returns `"SILENT"` for a silent answer, else
  `answer.verdict`). Both functions keep their signatures and behaviour. The board's new SVG
  letter layout changes *where* each letter sits (two arched rows instead of a circle — see
  "Thread geometry" below for why this is purely a presentational `buildLayout()` change) but not
  *which* letters are visited or *when*.
- **`src/hooks/useReducedMotion.ts`**: unchanged. `OuijaBoard` keeps calling it exactly as today.
- **`OuijaBoard`'s internal spelling effect** (the `useEffect` that watches `askCount`/`word` and
  drives `animate(x, ...)`/`animate(y, ...)` via Motion): unchanged control flow. Only
  `buildLayout()` changes its geometry (see below), and the CSS classes applied to the SVG
  elements change. `OuijaBoardProps` (`verdictWord`, `askCount`, `silent`, `summary`) is unchanged,
  so `IncidentPage.tsx` needs no change to how it calls `<OuijaBoard .../>`.

The burn state machine is entirely in `src/domain/challenge.ts` (`initChallenge`, `burn`,
`restoreAll`, `selectDisplayedAnswer`) and `src/hooks/useIncidentState.ts`. Neither file changes.
`IncidentPage.tsx` keeps calling `inc.burn(evidenceId)` exactly as today; only the *visual*
sequence that plays while the burn is pending (via `BurnFx`, above) changes, and only inside
`EvidenceBoard.tsx`'s rendering, which already runs after the state has already changed (the ghost
is explicitly documented today as "a visual layer only: the domain state has already changed").

## Thread geometry

`ThreadOverlay.tsx` keeps its full existing contract: `ThreadOverlayProps { claimId, evidenceIds }`,
`threadPath(claim, card, origin)` (cubic Bézier from the claim's left edge to the card's right
edge), `inViewport(rect)`, the resize/scroll/mutation-observer throttling, and the `motion.path`
`pathLength` animation. The restyle changes only:

- **Routing through column gutters** (Requirement 13.8): today `threadPath` draws a direct cubic
  Bézier between the two rects. The mockup's paths route through right-angle-ish elbows inside the
  gutters between columns (see the `M964 128 Q956 128 956 120 L956 22 ...` paths in `Seance.dc.html`).
  This is a change to the `d` string `threadPath` builds, not to its signature: the function still
  takes `(claim: DOMRect, card: DOMRect, origin: DOMRect)` and returns a path string. The new
  implementation computes the gutter midpoint (the x-coordinate halfway between the answer
  column's left edge and the evidence column's right edge, derived from `origin` and the two
  rects) and emits a path with two or three `L`/`Q` segments through that midpoint, mint-stroked
  with `drop-shadow`. This keeps `ThreadOverlay.test.tsx`'s existing assertions about *which* cards
  get a thread, *when* threads are empty, and the Bézier endpoints' anchoring (left edge / right
  edge) — the test's specific path-string assertions are the "layout, markup or class names" kind
  of Visual_Test content, so Requirement 1.5 allows updating the exact `d` value the test checks
  against the new routed path, while the `inViewport`/skip-off-viewport/claim-not-found/compact-row
  cases stay byte-for-byte the same tests.
- **End dots** (Requirement 13.8, 16.7): each thread's card-end gets a filled `<circle>` (mint,
  glow), currently absent. `ThreadOverlay` already computes the card-end point (`x2, y2` in
  `threadPath`); the restyle has `ThreadOverlay` also return that point per thread so it can render
  a `<circle cx={x2} cy={y2} r={4}>` with its own `opacity` transition delayed 600ms after the path
  draws, matching `Board.dc.html`'s `dotSt` (`opacity: drawn ? 1 : 0, transition: 'opacity 300ms
  ease 600ms'`). This is an additive render, not a prop change.
- **z-order / gutter-only drawing**: unchanged — `IncidentPage.css`'s existing rule that the overlay
  sits at `z-index: 0` behind `z-index: 1` opaque panels already satisfies "behind opaque panels,
  draws only in the gutters" (Requirement 13.9); the restyle keeps this rule, updating only the
  colour tokens.

## rAF pointer effects via CSS custom properties

Requirement 15.1 requires the hero cursor light to update via one `requestAnimationFrame`, writing
CSS custom properties, with no React state per pointer move. `HomeScreen.tsx` gains:

```tsx
const rafRef = useRef<number | null>(null);
const lightRef = useRef<HTMLDivElement>(null);

const onHeroPointerMove = useCallback((e: React.PointerEvent) => {
  if (reduced || !hoverCapable) return;
  const rect = e.currentTarget.getBoundingClientRect();
  const mx = ((e.clientX - rect.left) / rect.width) * 100;
  const my = e.clientY - rect.top;
  if (rafRef.current !== null) return; // already scheduled this frame
  rafRef.current = requestAnimationFrame(() => {
    rafRef.current = null;
    lightRef.current?.style.setProperty("--mx", `${mx}%`);
    lightRef.current?.style.setProperty("--my", `${my}px`);
  });
}, [reduced, hoverCapable]);
```

`hoverCapable` is read once via `window.matchMedia("(hover: none)").matches` (inverted), mirroring
the existing `prefersReducedMotion()` helper's pattern in `useReducedMotion.ts` — implemented as a
small sibling hook `useHoverCapable()` in the same hooks file area, but since `hooks/*.ts`
*behaviour* must not change per the Out-of-scope note, and this is a *new* hook rather than a
change to an existing one, it is added as a new exported function in a new file
`src/hooks/useHoverCapable.ts` (new file, not a change to `useReducedMotion.ts` or
`useIncidentState.ts`). This keeps Requirement 1.1's "keep every existing... hook" intact while
satisfying 15.3 ("while the device reports `(hover: none)`, disable the cursor light").

The `<div aria-hidden style={{ '--mx': ..., '--my': ... } as CSSProperties}>` element's CSS does the
actual rendering:

```css
.hero__light {
  background: radial-gradient(circle 380px at var(--mx, 50%) var(--my, 50%), rgb(242 179 90 / 9%), rgb(242 179 90 / 0%) 70%);
  transition: opacity 200ms ease;
}
```

Alpha 0.07–0.11 (Requirement 15.1) is achieved by varying the gradient's opacity stop based on the
`flicker` CSS animation applied to the same element (so the "0.07 to 0.11" range is a pure-CSS
animation range, not JS-computed — only position is JS-driven). On pointer leave, `opacity` is set
to 0 via a class toggle (one more `style.setProperty` inside the same rAF guard, or simply a CSS
`:hover`/`.hero:not(:hover) .hero__light { opacity: 0 }` rule, which needs no JS at all and is
preferred — simpler and still satisfies 15.2's fade-out).

## Reduced-motion and `document.hidden` handling

### Reduced motion

Unchanged mechanism: `useReducedMotion()` (hook, unchanged) plus the global
`@media (prefers-reduced-motion: reduce)` block in `theme.css` (unchanged mechanism, new selector
list). Every new ambient animation (`flicker`, `sway`, `drift-a`, `drift-b`, `mote-rise`,
`pulse-amber`, `pulse-mint`) is:

1. Driven by a CSS `@keyframes` rule (Requirement 17.1), referenced only via `animation:` in
   component CSS.
2. Covered by the existing universal reduced-motion block (`*, *::before, *::after { animation:
   none !important; transition: none !important; }`), which needs no per-animation edit.
3. Also given a `[data-motion="off"]` override where the component needs to show an explicit *final
   state* rather than just "animation stopped where it was" (e.g. the dial's lit letters, the
   planchette's resting position, the fog's steady opacity) — this mirrors the existing pattern in
   `OuijaBoard.css`'s `.ouija[data-motion="off"] .dial__ring { animation: none }` and
   `HomeScreen.css`'s `.home[data-motion="off"] .drawer { transition: none }`.

`AmbientFog`, `DustMotes`, `BurnFx`, and the re-skinned `OuijaBoard`/`PreviewCard`/`Drawer` each read
`useReducedMotion()` themselves and set `data-motion="off"|"on"` on their own root, continuing the
established per-component pattern (never a new global flag). `BurnFx` additionally short-circuits
its *JS* timeline (the `later()`-style staged `setTimeout`s already used by `IncidentPage`'s focus
management) exactly as `EvidenceBoard.tsx` does today: under reduced motion the dissolve plays no
ghost and the Gone row appears immediately (existing test
`reducedMotion.matrix.test.tsx` → "Evidence board dissolve (6.12)" already asserts this; task 11
updates that describe block's numbers to the new requirement IDs without changing its assertions).

`reducedMotion.matrix.test.tsx` (Requirement 17.5) is rewritten in task 11 to one case per item in
the list: cursor candle (pointer light), flame flicker (hero accent text-shadow), fog, motes, mini
board teaser, toe tags, breath (header glow), planchette spelling, threads, burn, restore all,
answer-card glow with meter transitions. Each case follows the existing two-part pattern already in
the file: (a) a CSS-only assertion that the keyframe/transition exists and is covered by the global
block, and (b) a component-render assertion that `data-motion="off"` is set and the final state
renders immediately.

### `document.hidden`

Requirement 17.4 ("while `document.hidden` is true, pause every ambient loop") applies only to the
*pure-CSS* `@keyframes` loops (`flicker`, `sway`, `drift-a`, `drift-b`, `mote-rise`, `pulse-amber`,
`pulse-mint`, `rise` is not a loop) since Requirement 17.1 already forbids `setInterval`-driven
loops entirely — there is no JS timer to pause. CSS animations do not consume CPU meaningfully when
the tab is hidden in modern browsers, but the requirement is satisfied explicitly and testably by
adding one small hook, `useDocumentHidden()` (new file `src/hooks/useDocumentHidden.ts`, mirroring
`useReducedMotion.ts`'s `useSyncExternalStore`-free `useState`+`useEffect` pattern with the
`visibilitychange` event), and a single top-level class:

```tsx
// App.tsx — new, minimal addition
const hidden = useDocumentHidden();
...
<div className="app-root" data-page-hidden={hidden ? "true" : "false"}>
```

```css
/* theme.css — new rule, alongside the existing reduced-motion block */
[data-page-hidden="true"] * ,
[data-page-hidden="true"] *::before,
[data-page-hidden="true"] *::after {
  animation-play-state: paused !important;
}
```

This is additive to `App.tsx` (a new attribute on the existing root `<div>`, not a behaviour
change to data loading or routing) and does not touch `useIncidentState`/`useHashRoute`. One new
test file `src/hooks/useDocumentHidden.test.ts` and one assertion added to `a11y.css.test.ts`
(task 11) cover it: toggling `document.visibilityState`/dispatching `visibilitychange` flips the
attribute, and the CSS rule exists.

## A11y

Requirement 14 is satisfied by continuing every pattern already proven in the current codebase and
pinned by `a11y.css.test.ts`:

- **44px targets** (14.1): the existing `.hit`/`.hit::after` mechanism is kept verbatim; new
  Controls (toe-tag chips that are actually links/buttons, the burn buttons re-skinned via
  `BurnFx`'s sibling button, the pointer-light hero wrapper's child CTAs) get the `hit` class the
  same way current ones do. `a11y.css.test.ts`'s "gives every interactive class a 44px target"
  test's `hitClasses` list is extended with the new/renamed classes (e.g. `drawer` stays, toe-tag
  chip classes are added) in task 1/11.
- **Focus ring on keyboard only, never on pointer** (14.2): unchanged `:focus-visible` mechanism;
  only the ring colour token changes (`--amber`).
- **Contrast 4.5:1** (14.3): enforced by the rewritten `tokens.test.ts` (see token table above).
- **No colour-only state** (14.4): every state that currently carries text continues to (verdict
  word, level badge text, "burned"/"missing" tags, filter counts). The toe-tag shape itself (a
  punched-hole polygon) is a *shape* cue for "this is a tag," which is decorative, not a state
  indicator, so it needs no text duplicate.
- **Decorative layers `aria-hidden`** (14.5): `AmbientFog`, `DustMotes`, `BurnFx`'s ember/ash
  layer, the wood-grain `repeating-linear-gradient` backgrounds, the dial's letters/words/GOOD BYE
  text are all presentational text *inside* an `aria-hidden` SVG wrapper already (the dial reads
  its state through the separate `role="img" aria-label`/`aria-live` regions, unchanged) — new
  pieces (fog, motes, candle glow, grain) are each given `aria-hidden="true"` at their own root, a
  one-line requirement checked by a new `a11y.css.test.ts` case that greps `AmbientFog.tsx`,
  `DustMotes.tsx`, and `BurnFx.tsx` for `aria-hidden="true"` the same way the existing suite greps
  for `hit` classes.
- **Keyboard-operable** (14.6): no interaction changes handler type (still native `<button>`,
  `<input type="radio">`, `role="group"`); `IncidentPage.a11y.test.tsx`'s tab-order test continues
  unmodified in structure, with its DOM-order expectation updated only if the new mobile/desktop
  layout order changes DOM order (see "Incident layout" in Requirement 7 — DOM order is header,
  timeline, evidence, ask, board, answer, gone for mobile per the Decisions section; desktop keeps
  evidence/ask/answer in DOM order with CSS order reserved — note `IncidentPage.layout.test.ts`
  already asserts **no CSS `order` property is used**, so the mobile single-column requirement is
  satisfied by *DOM order* matching the required visual order outright, not by reordering with CSS;
  task 10 moves markup, not just styles).
- **Plain controls, no texture** (14.7): buttons/tabs/chips/inputs keep flat `background`/`border`
  values from `tokens.css` (amber/outline/panel), never `var(--paper)` or a wood/wax gradient — a
  new `a11y.css.test.ts` case asserts no Control class (`.btn`, `.filter-control__option`,
  `.citation-chip`, `.question-picker__chip`, toe-tag-shaped Controls if any — there are none, tags
  are always non-interactive decoration around a sibling Control) has `background-image` set to a
  radial/conic gradient.
- **One h1 per page** (14.8): unchanged — `HomeScreen`'s `<h1>` and `IncidentHeader`'s `<h1>` stay
  the only `h1`s; `App.tsx`'s focus-on-route-change effect is unchanged.
- **Hover states** (14.9): `.btn:hover`/`.drawer:hover`/link `:hover` rules get the "lighten 6%,
  links amber" values (`filter: brightness(1.06)` for buttons, `color: var(--amber)` for links,
  `cursor: pointer` only on Controls — already true, since only `<button>`/`<a>`/`<input>` receive
  `cursor: pointer` today).

## Rules-only state

No change to *how* rules-only is determined (`src/domain/challenge.ts`'s `selectDisplayedAnswer`,
unchanged) or exposed (`AnswerView.rulesOnly`, unchanged, from `src/components/answerView.ts`).
The restyle changes only the rendering in `Parchment.tsx`'s existing `RulesOnlyLabel()` (dashed
pill, Requirement 10.2) and `ProvenanceFooter.tsx`'s existing classifier-only branch (Requirement
10.11's exact string `"no AI answer for this burn state"`, which today renders
`CLASSIFIER_PROVENANCE_TEXT = "Built by the classifier from the captured evidence, no model"` — this
is a **text change**, not a behavioural one: task 6 updates `CLASSIFIER_PROVENANCE_TEXT` to the
required string and updates the one test (`Parchment.test.tsx`/`ProvenanceFooter`-adjacent) that
asserts the old string).

## Teaser-line and drawer derivation from real data

Both already come from real data today; the restyle changes only *formatting*, never the data
source:

- **Teaser lines** (Requirement 4.6): `PreviewCard.tsx` currently renders `previewSample(bundle)`'s
  `burns[].text` (free-form effect text like `"verdict OOM → ROLLOUT"`). Requirement 4.6 instead
  requires the home preview to show, for bundle `dd7bede6`, one line per precomputed single-burn
  variant in `public/data/index.json` whose `verdict` differs from the full variant's `verdict`,
  plus E007 specifically, formatted `"Burn <id> → <VERDICT> · <level>"`. This is **not** the same
  computation as `previewSample` (which burns the *first claim's first two citations* live via the
  classifier, a different and narrower sample than "every precomputed variant with a changed
  verdict"). The design adds a new pure function `src/domain/teaserLines.ts`:

  ```ts
  export interface TeaserLine { evidenceId: string; verdict: string; level: ClaimLevel | null; }

  /** One line per single-burn Answer_Index entry for `bundleId` whose verdict differs from the
   *  full-variant verdict, plus any entry for `extraEvidenceId` (e.g. "E007") even when unchanged,
   *  each with the level of that variant's precomputed answer (verdict-only when no claim cites). */
  export function teaserLines(
    index: AnswerIndex,
    bundleId: string,
    answerByFile: (file: string) => PrecomputedAnswer | undefined,
    extraEvidenceId: string,
  ): TeaserLine[]
  ```

  `PreviewCard.tsx` calls this (via the already-loaded `answerIndex`/`loader` from
  `useMorgueData()`, which `PreviewCard` does not currently consume — it is extended to read
  `useMorgueData()` for `answerIndex` and to `loader.loadAnswer` the needed files, the same pattern
  `useIncidentState` already uses) instead of `previewSample`'s burn list. `previewSample.ts` is
  **not deleted** — Requirement 1.1 keeps every existing domain module's exported functions, and
  `previewSample` is reused nowhere else, but removing a function the requirements never ask to
  remove would be an unrequested change; it simply becomes unused by `PreviewCard` and keeps its own
  passing tests. (If review later shows this leaves dead code, that is a one-line follow-up, not a
  blocker here, since Requirement 1.1 explicitly protects keeping it.)

- **Drawers** (Requirement 4.1–4.2): already fully real — `Drawer.tsx` already reads `caseStats`,
  `classifySafely`, `bundle.pod.name`, `bundle.namespace`, `bundle.trigger`,
  `bundle.collectedAt` with zero invented data. No logic change, only the re-skin in the component
  table above (toe-tag shape, stamp, handle bar already present as a decorative `<span>`).

## Verdict-from-trigger wording

Requirement 6.7, 6.9, 6.10 and 18.11: the tile reads `"<level> · <id>"` for a citing claim. When the
verdict comes from the trigger alone and the producing claim cites no evidence (for example `DELETED`
from `pod_deleted`), it reads `"<VERDICT> · from trigger <trigger>"`, never `"no claim supported"`.

The existing `verdictLine` in `src/domain/verdictClaim.ts` returns `"<level> by <id>"` and is covered
by Behaviour_Tests in `src/domain`. Requirement 1.4 keeps those tests unchanged, so **`verdictLine`
and `verdictClaim.ts` are not edited**. The new wording lives in a new file
`src/domain/verdictLabel.ts`, which imports `verdictClaim` from the existing module:

```ts
/** True when verdictClaim finds a claim for the verdict and that claim cites no evidence. */
export function isTriggerOnly(verdict: string, claims: readonly Claim[]): boolean;

/** "<level> · <id>" for a citing claim; "<VERDICT> · from trigger <trigger>" for a trigger-only
 *  verdict; "no claim supported" only when no claim produced the verdict at all. */
export function verdictLabel(verdict: string, claims: readonly Claim[], trigger: string): string {
  const claim = verdictClaim(verdict, claims);
  if (!claim) return "no claim supported";
  const id = claim.citations[0]?.evidenceId;
  return id ? `${claim.level} · ${id}` : `${verdict} · from trigger ${trigger}`;
}
```

`VerdictTile.tsx` calls `verdictLabel(verdict, claims, bundle.trigger)` and renders the verdict word
and the label beneath it. `IncidentPage.tsx` computes the board `summary` with the same function:

```ts
const label = verdictLabel(verdict, findings.claims, bundle.trigger);
const summary = isTriggerOnly(verdict, findings.claims)
  ? label
  : displayed && !displayed.silent ? claimSummary(displayed.claims[0]) : undefined;
```

The tile and the board therefore show the same string for a trigger-only verdict (Requirement 6.10).
`OuijaBoardProps` is unchanged.

## Data models

No schema changes. `@spectral/schema`'s `EvidenceBundle`, `Claim`, `PrecomputedAnswer`,
`AnswerIndex`, `Provenance` are read exactly as today. The only new *shape* introduced by this
restyle is the `TeaserLine` interface above, which is UI-local (not a shared schema type) because
it is derived data for one preview card, not a bundle contract.

```ts
// src/domain/teaserLines.ts — new, UI-local
export interface TeaserLine {
  evidenceId: string;
  verdict: string;
  level: ClaimLevel | null; // null when no claim cites anything for this variant
}
```

## Error handling

Unchanged. `App.tsx`'s load-failure branch, `useIncidentState`'s `notice`/`lastIssue` surfaces, and
`EvidenceBoard`'s "could not be classified" fallback via `classifySafely` all keep their current
behaviour; only their container's visual styling (paper/panel backgrounds, amber/ember accents)
changes. No new error path is introduced: the two new data reads (`PreviewCard`'s
`loader.loadAnswer` calls for teaser lines) reuse the existing `LoadResult<T>` pattern — a failed
load simply omits that teaser line (empty `TeaserLine[]` entry skipped), never throws, mirroring
`useIncidentState`'s existing "missing file ⇒ rules-only, never a crash" philosophy.

## Testing Strategy

### Unit and example-based tests

Most of Requirement 1–20's acceptance criteria are static, presentational, or already covered by
existing tests on unchanged domain code, so they are verified with example-based tests that read
rendered output, CSS text, or fixed fixtures, following the house style already used by
`tokens.test.ts`, `a11y.css.test.ts`, and `IncidentPage.layout.test.ts`:

- **Token/CSS sweeps** (Requirements 2, 3, 14.1, 14.3, 14.7, 17.1, 17.2): rewritten
  `tokens.test.ts`, `a11y.css.test.ts`, and `reducedMotion.matrix.test.tsx` assert the new token
  names/values, the new keyframe list, the 44px/contrast/no-texture rules, and the "no
  non-transform/opacity/filter/box-shadow animation except Burn's collapse" sweep, exactly as the
  current files do for the old palette.
- **Component re-skins** (every row of the component mapping table with "No" in the "New
  component?" column): existing component test files (`IncidentHeader.test.tsx`,
  `VerdictTile`-adjacent tests in `clickThroughFixes.test.tsx`, `EvidenceBoard.test.tsx`,
  `EvidenceBoard.redesign.test.tsx`, `OuijaBoard.test.tsx`, `OuijaBoard.dial.test.tsx`,
  `Parchment.test.tsx`, `TimelineStrip.test.tsx`, `QuestionPicker.test.tsx`,
  `HomeScreen.test.tsx`, `HomeScreen.redesign.test.tsx`) are updated in place, task by task in the
  delivery order of Requirement 20.1, to assert the new classes/text/markup while keeping every
  assertion about props, callbacks, `aria-*` attributes and keyboard behaviour unchanged.
- **New presentational components** (`BurnFx`, `AmbientFog`, `DustMotes`, `ToeTag`): one new
  co-located test file each (`BurnFx.test.tsx`, `AmbientFog.test.tsx`, `DustMotes.test.tsx`,
  `ToeTag.test.tsx`), asserting `aria-hidden`, `data-motion`, and the stage/tone rendering
  contracts above with 2–3 concrete examples per stage/tone — these are presentational components
  with a small, enumerable state space, so example-based tests give full coverage without PBT.
- **New hooks** (`useHoverCapable`, `useDocumentHidden`): one new test file each, following
  `useReducedMotion.test.ts`'s existing pattern of stubbing `matchMedia`/dispatching the relevant
  event and asserting the returned boolean.
- **Regression tests required by Requirement 18**: items 18.1–18.10 are already satisfied by
  existing tests on unchanged domain/behaviour code (`VerdictTile`, `ChangeSummary`,
  `dialFontSize`, excerpts, `evidenceSummary`, answer-card styling, thread layering, citation
  dedup). Tasks add a regression test for each item (groups 2 to 8) in new or Visual_Test files, and
  Behaviour_Tests stay unchanged. Item 18.11 is covered by an example test in task 3.8 and by
  Property 4 below.

### Property-based tests

Property-based tests target the small number of acceptance criteria that are pure functions over
a meaningfully large input space, per the decision guide: `teaserLines`/`formatTeaserLine`,
`verdictLabel` (and its `isTriggerOnly` helper), `threadPath`'s endpoint anchoring, the pointer
light's frame-batching, and the document-hidden attribute state machine. Each is written with
`fast-check`, minimum 100 runs, tagged with its feature name and property number, placed next to
the function it tests (`src/domain/teaserLines.property.test.ts`,
`src/domain/verdictLabel.property.test.ts`, `src/components/ThreadOverlay.property.test.tsx`,
`src/components/HomeScreen.pointerLight.property.test.tsx`,
`src/hooks/useDocumentHidden.property.test.ts`), matching the existing
`OuijaBoard.geometry.property.test.tsx`/`EvidenceCard.property.test.tsx` convention of one
property file per concern rather than one combined file.

Everything else in the requirements (layout order, colour values, animation property allow-lists,
contrast ratios, decorative `aria-hidden` sweeps) varies only across a handful of fixed
configurations (one desktop width, one mobile width, one token table, one keyframe list), so
generating hundreds of randomized inputs would not exercise more branches than the existing
fixed-example style already does — these stay example-based per the decision guide's first
question ("does behaviour vary meaningfully with input?").

### Test secrets

No test, fixture, or property generator in this restyle needs secret-shaped data: every new test
touches presentation, geometry, or index/answer lookups built from the existing
`fixtures/captured/*.json` and `public/data/*.json`. If a future task under this spec needs a
redacted-value example, it must use `packages/investigator/src/testing/fake-secrets.ts` and must
never write a secret-shaped literal, per the workspace security rules.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Teaser lines only report variants that changed verdict, or the required extra evidence id

For any `AnswerIndex` containing a full variant (`removedEvidenceId: null`) and any set of single-burn variants for the same `bundleId`, `teaserLines(index, bundleId, answerByFile, extraEvidenceId)` returns one line per returned entry such that either the entry's `verdict` differs from the full variant's `verdict`, or the entry's `evidenceId` equals `extraEvidenceId`; no returned line corresponds to an index entry that does not exist.

**Validates: Requirements 4.6**

### Property 2: Teaser line text follows the fixed template

For any `TeaserLine` produced by `teaserLines`, formatting it for display produces exactly `"Burn <evidenceId> → <VERDICT> · <level>"` when a level is available, and `"Burn <evidenceId> → <VERDICT>"` when no claim cites anything for that variant, with `<VERDICT>` always the variant's own verdict string, never a hard-coded one.

**Validates: Requirements 4.6, 4.3**

### Property 3: A citing claim's verdict label always reports that claim's level and first citation

For any claim with at least one citation and any verdict/trigger, `verdictLabel(verdict, claims, trigger)` returns exactly `"<level> · <firstCitationEvidenceId>"`, regardless of the trigger argument.

**Validates: Requirements 6.7**

### Property 4: A trigger-only verdict never reads "no claim supported" and always names its trigger

For any verdict whose producing claim exists but cites no evidence, and any non-empty trigger string, `verdictLabel(verdict, claims, trigger)` returns a string containing both the literal verdict and the literal trigger text, and never returns the string `"no claim supported"`.

**Validates: Requirements 6.9, 6.10, 18.11**

### Property 5: Thread paths always anchor to the claim's left edge and the card's right edge

For any claim rectangle, card rectangle and origin rectangle, the path `threadPath` builds starts at a point whose coordinates equal the claim's left edge at vertical mid-height (relative to `origin`), and ends at a point whose coordinates equal the card's right edge at vertical mid-height (relative to `origin`), regardless of the relative position of the two rectangles.

**Validates: Requirements 13.8**

### Property 6: The pointer light schedules at most one animation frame per batch of pointer moves and triggers no re-render

For any sequence of simulated `pointermove` events dispatched before an animation frame callback fires, the hero pointer-light handler calls `requestAnimationFrame` at most once and never calls a React state setter; after the frame fires, exactly one more frame may be scheduled by a subsequent move.

**Validates: Requirements 15.1**

### Property 7: The page-hidden attribute always reflects the latest visibility state

For any sequence of `document.hidden` toggles (dispatched as `visibilitychange` events in any order, including repeats), the root element's `data-page-hidden` attribute after each event equals `"true"` exactly when `document.hidden` was `true` at that event, regardless of how many prior toggles occurred.

**Validates: Requirements 17.4**

