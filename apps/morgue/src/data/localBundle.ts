import { parseBundle, verifyManifest, type EvidenceBundle } from "@spectral/schema";

/** 5 MiB. */
export const LIMIT_BYTES = 5 * 1024 * 1024;

export const MESSAGES = {
  notJson: "That is not a .json file. Choose the JSON file written by spectral collect.",
  tooLarge: "That file is larger than 5 MB. A Spectral Evidence bundle is smaller than that.",
  severalFiles: "Drop one file at a time.",
  unreadable: "The file could not be read. Try again.",
  invalidJson: "That file is not valid JSON.",
} as const;

export type LocalResult = { ok: true; bundle: EvidenceBundle } | { ok: false; message: string };

const MAX_PART = 120;

function clip(text: string): string {
  return text.length > MAX_PART ? `${text.slice(0, MAX_PART)}…` : text;
}

/** Type and size checks that run before the file is read. Returns a message, or null when the file may be read. */
export function checkFile(file: { name: string; size: number }): string | null {
  if (!file.name.toLowerCase().endsWith(".json")) return MESSAGES.notJson;
  if (file.size > LIMIT_BYTES) return MESSAGES.tooLarge;
  return null;
}

/** JSON syntax, then `parseBundle`, then `verifyManifest`. Never throws. */
export function validateText(text: string): LocalResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, message: MESSAGES.invalidJson };
  }

  const parsed = parseBundle(json);
  if (!parsed.success) {
    const first = parsed.issues[0];
    const path = first && first.path !== "" ? clip(first.path) : "the top level";
    const detail = first ? clip(first.message) : "unreadable";
    return { ok: false, message: `That is not a Spectral Evidence bundle. First problem: ${path}: ${detail}.` };
  }

  const verified = verifyManifest(parsed.data);
  if (!verified.ok) {
    const first = verified.mismatches[0];
    const where = first ? ` First mismatch: ${clip(first.evidenceId)} (${first.reason}).` : "";
    return {
      ok: false,
      message: `This bundle's manifest does not match its evidence. The evidence was edited after capture.${where}`,
    };
  }

  return { ok: true, bundle: parsed.data };
}
