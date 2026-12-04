/**
 * Timeline of the mini board teaser (Req 15.7). Pure CSS at run time: the planchette hop, the lit
 * letters and the word fade are `@keyframes` generated once per verdict word, so the loop needs no
 * `setInterval` and no per-tick `setState` (Req 17.1). Only transform and opacity are animated (17.2).
 */
export const TEASER_HOP_MS = 600;
export const TEASER_STEP_MS = 900;
export const TEASER_HOP_EASE = "cubic-bezier(.3,.7,.3,1)";
const WORD_FADE_MS = 600;
const REST_MS = 1800;
const RETURN_MS = 600;
const TAIL_MS = 300;

export interface TeaserStop {
  /** Upper-case letter on the board. */
  ch: string;
  x: number;
  y: number;
}

export interface TeaserPlan {
  /** Length of one loop in ms. */
  cycleMs: number;
  /** Time the planchette lands on each step, in ms from the loop start. */
  landMs: number[];
  /** First step that spells each distinct letter, as landing time in ms. */
  litAt: Map<string, number>;
  /** Keyframes for the planchette, the word and each cover, plus the per-letter animation rules. */
  css: string;
}

const pct = (ms: number, cycle: number) => `${((ms / cycle) * 100).toFixed(4)}%`;
const at = (x: number, y: number) => `transform:translate(${x}px,${y}px)`;

/** Build the loop for the stops of a word. `home` is where the planchette waits between loops. */
export function buildTeaser(stops: readonly TeaserStop[], home: { x: number; y: number }): TeaserPlan {
  const n = stops.length;
  // spell, fade the word in, rest, then hop home (RETURN_MS) and settle (TAIL_MS) before the loop restarts
  const cycleMs = n * TEASER_STEP_MS + WORD_FADE_MS + REST_MS + RETURN_MS + TAIL_MS;
  const landMs = stops.map((_, k) => k * TEASER_STEP_MS + TEASER_HOP_MS);
  const litAt = new Map<string, number>();
  stops.forEach((s, k) => {
    if (!litAt.has(s.ch)) litAt.set(s.ch, landMs[k]!);
  });
  const returnStart = cycleMs - RETURN_MS - TAIL_MS;
  const resetStart = returnStart + RETURN_MS; // the covers are back by the time the planchette is home

  const hop: string[] = [`0%{${at(home.x, home.y)};animation-timing-function:${TEASER_HOP_EASE}}`];
  stops.forEach((s, k) => {
    if (k > 0) {
      const p = stops[k - 1]!;
      hop.push(`${pct(k * TEASER_STEP_MS, cycleMs)}{${at(p.x, p.y)};animation-timing-function:${TEASER_HOP_EASE}}`);
    }
    hop.push(`${pct(landMs[k]!, cycleMs)}{${at(s.x, s.y)}}`);
  });
  const last = stops[n - 1] ?? home;
  hop.push(`${pct(returnStart, cycleMs)}{${at(last.x, last.y)};animation-timing-function:${TEASER_HOP_EASE}}`);
  hop.push(`${pct(returnStart + TEASER_HOP_MS, cycleMs)}{${at(home.x, home.y)}}`);
  hop.push(`100%{${at(home.x, home.y)}}`);

  const wordIn = n * TEASER_STEP_MS;
  const word = [
    `0%{opacity:0}`,
    `${pct(wordIn, cycleMs)}{opacity:0}`,
    `${pct(wordIn + WORD_FADE_MS, cycleMs)}{opacity:1}`,
    `${pct(returnStart, cycleMs)}{opacity:1}`,
    `${pct(returnStart + TEASER_HOP_MS / 2, cycleMs)}{opacity:0}`,
    `100%{opacity:0}`,
  ];

  const covers = Array.from(litAt.entries()).map(([ch, land]) => {
    const frames = [
      `0%{opacity:1}`,
      `${pct(land, cycleMs)}{opacity:1}`,
      `${pct(land + 150, cycleMs)}{opacity:0}`,
      `${pct(returnStart, cycleMs)}{opacity:0}`,
      `${pct(resetStart, cycleMs)}{opacity:1}`,
      `100%{opacity:1}`,
    ];
    return (
      `@keyframes preview-cover-${ch}{${frames.join("")}}\n` +
      `.home[data-motion="on"] .preview__letter-cover[data-letter="${ch}"]{opacity:1;animation:preview-cover-${ch} ${cycleMs}ms linear infinite}`
    );
  });

  const css = [`@keyframes preview-hop{${hop.join("")}}`, `@keyframes preview-word{${word.join("")}}`, ...covers].join("\n");
  return { cycleMs, landMs, litAt, css };
}
