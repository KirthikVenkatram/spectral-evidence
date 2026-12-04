export const BURNED_BY_YOU = "burned by you";

/**
 * Display wording for evidence the user burned. Stored answers and bundles say "removed in Evidence
 * Challenge"; the reader sees "burned by you". Text only, the data is not changed.
 */
export function burnedWording(text: string): string {
  return text.replace(/removed in Evidence Challenge/gi, BURNED_BY_YOU).replace(/Evidence Challenge/gi, BURNED_BY_YOU);
}
