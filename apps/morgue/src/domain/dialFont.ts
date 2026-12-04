const MAX_PX = 28;
const MIN_PX = 10;
/** Usable width inside the 112px preview disc, and the average bold glyph width incl. letter spacing. */
const USABLE_PX = 84;
const GLYPH_EM = 0.78;

/** Font size in px so a verdict word fits the preview disc on one line. */
export function dialFontSize(word: string): number {
  const len = Math.max(word.length, 1);
  const px = Math.floor(USABLE_PX / (len * GLYPH_EM));
  return Math.max(MIN_PX, Math.min(MAX_PX, px));
}
