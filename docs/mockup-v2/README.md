# Mockup v2 · Séance

Source of truth for the look of the Morgue app. It replaces `docs/mockup/` (the v1 Geist/aurora style).

- `Morgue.dc.html`, `MorgueMobile.dc.html`: the home page (drawers, toe tags, hero board teaser, how it works).
- `Seance.dc.html`: the incident page, interactive (summon, burn, restore, answer toggle, filters).
- `SeanceBurned.dc.html`, `SeanceRulesOnly.dc.html`, `SeanceMobile.dc.html`: the same page in other states.
- `Board.dc.html`, `BoardStates.dc.html`: the ouija board in its waiting, spelling, answered and silent states.
- `BurnPaper.dc.html`: the paper-to-ash burn animation (1.1 s).
- `shot-*.jpg`: screenshots of each board at 1440 px (390 px for mobile).

The `.dc.html` files are design prototypes, not app code. Copy the look (colours, type, spacing, shapes, motion). Do not copy the markup or inline styles verbatim.

## Design tokens

| Token | Value | Use |
|---|---|---|
| bg | `#0B0908`, radial `#22170F` at the top | page |
| panel | `#17110D` → `#120D0A` | header, dark panels |
| line | `#2A211A` | dark borders |
| bone | `#E9DFC9` / `#F1E8D4` | text on dark |
| paper | `#E8DCC0`-ish, tag `#D9C9A3` | evidence cards, answer card, toe tags |
| ink | `#2A1F17` | text on paper |
| amber | `#F2B35A` | the next thing to click (primary CTA, selected chip, links on hover) |
| mint | `#9FF2CF`, `#CDEBD9` / `#143A2A` highlight | spirits: threads, cited glow, quoted spans |
| ember | `#FF6A4D`, `#8E1F19` on paper | burning, the verdict, the Burn buttons |

Fonts: Cinzel for small-caps labels, IM Fell English for headings and the answer text, Inter for UI, JetBrains Mono for ids, quotes and evidence content. Load them self-hosted or from Google Fonts with `display=swap`. The system fallbacks must still look right.

Rule: the costume goes on surfaces only (paper, wood, wax, fog). Controls (buttons, tabs, chips, inputs) stay plain and modern, with 44 px targets and visible focus.

## Where the mockup's data is fake (the app must use the real data)

1. **Home cases.** The mockup shows checkout-api, ledger-sync, notify-dispatch (ROLLOUT) and cron-reaper. These are invented. The drawers are the 5 real bundles in `public/data/bundles/index.json`: probe-ghost, image-ghost, oom-ghost, grimstone-deleted-pod and grimstone-payments-worker. Each drawer shows that bundle's real classifier verdict, pod name and evidence counts. There is no ROLLOUT case.
2. **Featured case.** It is `grimstone-payments-worker`, bundle `dd7bede6`. The teaser lines "Burn E001 → ROLLOUT · probable" and "Burn E007 → OOM · confirmed" must be computed from the precomputed variants and the classifier, never hard-coded. Both happen to be true today.
3. **Question chips.** Each bundle has one precomputed question (see `public/data/index.json`). That question is the first chip and the only one that gets an AI answer. Other chips, and any burn that has no precomputed file, show the "Rules only" state: the classifier verdict, its cited evidence, and "no AI answer for this burn state". Never invent an answer.
4. **Answer text, claims, levels, citations and quotes** come from the answer JSON. The highlighted spans in evidence cards are the exact cited quotes, located in the evidence content.
5. **Header chips.** "12 evidence · 2 missing" and "0 secrets redacted" are computed from the bundle. The trigger chip is the bundle's trigger. "died at 09:44" is the termination time, or the deletion or last-event time for a deleted pod.
6. **The timeline strip** comes from real evidence timestamps: up to 4 key events (rollout, scale, kill, restart), each with its evidence id.
7. **The footer** "quotes verified verbatim · certainty capped by rules · model … · pre-computed" comes from `provenance`.
