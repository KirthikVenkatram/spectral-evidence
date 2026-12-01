import type { EvidenceBundle } from "./bundle.js";
import { hashContent } from "./hash.js";

export type ManifestMismatch = {
  evidenceId: string;
  reason: "hash_mismatch" | "missing_entry" | "unknown_entry";
};

export type VerifyResult = { ok: true } | { ok: false; mismatches: ManifestMismatch[] };

/** Recompute every evidence item's hash and compare it to the manifest. */
export function verifyManifest(bundle: EvidenceBundle): VerifyResult {
  const expected = new Map<string, string>();
  for (const entry of bundle.manifest.entries) {
    if (!expected.has(entry.evidenceId)) expected.set(entry.evidenceId, entry.sha256);
  }

  const mismatches: ManifestMismatch[] = [];
  const seen = new Set<string>();
  for (const item of bundle.evidence) {
    seen.add(item.id);
    const hash = expected.get(item.id);
    if (hash === undefined) {
      mismatches.push({ evidenceId: item.id, reason: "missing_entry" });
    } else if (hash !== hashContent(item.content)) {
      mismatches.push({ evidenceId: item.id, reason: "hash_mismatch" });
    }
  }
  for (const id of expected.keys()) {
    if (!seen.has(id)) mismatches.push({ evidenceId: id, reason: "unknown_entry" });
  }

  return mismatches.length === 0 ? { ok: true } : { ok: false, mismatches };
}
