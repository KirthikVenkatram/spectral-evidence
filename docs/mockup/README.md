# Approved UI mockup

These two files are the approved design for the morgue UI redesign
(spec: `.kiro/specs/morgue-ui-redesign`). They are the source of truth for
layout, spacing, colours, type, radii and animation.

- `incident.dc.html`: the incident page (header bar, title, verdict tile,
  timeline, evidence | spirit dial | answer columns).
- `home.dc.html`: the morgue home (hero, preview card, case grid, steps, footer).

Format: HTML with inline styles. `<sc-for list="{{x}}" as="y">` repeats its
children for each item returned by `renderVals()` in the script block at the
bottom; `{{y.field}}` inserts that item's value. Everything else is plain
HTML and CSS: read measurements (dial 340px, letter radius 140px, lens
46px, radii, gaps, font sizes) directly from the inline styles and the
`<style>` block in `<helmet>`.

The copy in the mockup is illustrative. The app must render real values
from the bundles and precomputed answers, never these strings.
