/** Strict ISO-8601 UTC: YYYY-MM-DDTHH:MM:SS with optional fraction, ending in Z. */
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function parseIso(value: string | null | undefined): Date | undefined {
  if (typeof value !== "string" || !ISO_UTC_RE.test(value)) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  // Reject calendar overflow such as 2026-02-31, which some engines roll over.
  if (value.slice(0, 10) !== date.toISOString().slice(0, 10)) return undefined;
  return date;
}
