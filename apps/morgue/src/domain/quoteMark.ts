/** One marked/unmarked run of Evidence_Card content. */
export type ContentSegment = { text: string; marked: boolean };

/**
 * Exact, case-sensitive, first-occurrence-only split (Requirements 7.3, 7.10).
 * Segment texts concatenate to `content`; at most one segment is marked;
 * none is marked when the quote is empty or absent. Empty segments are omitted.
 */
export function splitByQuote(content: string, quote: string): ContentSegment[] {
  if (content === "") return [];
  const index = quote === "" ? -1 : content.indexOf(quote);
  if (index < 0) return [{ text: content, marked: false }];
  const segments: ContentSegment[] = [];
  if (index > 0) segments.push({ text: content.slice(0, index), marked: false });
  segments.push({ text: quote, marked: true });
  const end = index + quote.length;
  if (end < content.length) segments.push({ text: content.slice(end), marked: false });
  return segments;
}
