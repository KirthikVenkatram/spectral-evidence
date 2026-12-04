const OPENING = /^["\u201C]/;
const CLOSING = /["\u201D]$/;

/**
 * The quote as a citation chip shows it: wrapped in curly quotes, unless it already starts and ends
 * with a double quote, so a JSON fragment like `"changeCause": "release v2.4.0"` is not doubled up.
 */
export function chipQuote(quote: string): string {
  if (quote.length >= 2 && OPENING.test(quote) && CLOSING.test(quote)) return quote;
  return `\u201C${quote}\u201D`;
}
