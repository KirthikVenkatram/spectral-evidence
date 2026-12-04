const MAX_PX = 28;
const MIN_PX = 10;
/** Usable width inside the 112px preview disc, and the average bold glyph width incl. letter spacing. */
const USABLE_PX = 84;
export const GLYPH_EM = 0.78;

/** Largest whole-pixel font size, between `minPx` and `maxPx`, at which `word` fits `usablePx` on one line. */
export function fitFontSize(word: string, usablePx: number, maxPx: number, minPx: number): number {
  const len = Math.max(word.length, 1);
  const px = Math.floor(usablePx / (len * GLYPH_EM));
  return Math.max(minPx, Math.min(maxPx, px));
}

/** Font size in px so a verdict word fits the preview disc on one line. */
export function dialFontSize(word: string): number {
  return fitFontSize(word, USABLE_PX, MAX_PX, MIN_PX);
}
