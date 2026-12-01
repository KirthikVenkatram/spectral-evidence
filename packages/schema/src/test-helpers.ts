import type { EvidenceBundle } from "./bundle.js";
import type { EvidenceItem, MissingEvidence } from "./evidence.js";
import { hashContent } from "./hash.js";

/** Build a structurally valid bundle with a correct manifest. Test-only. */
export function buildBundle(
  evidence: EvidenceItem[],
  over: Partial<Omit<EvidenceBundle, "evidence" | "manifest">> & { missingEvidence?: MissingEvidence[] } = {},
): EvidenceBundle {
  return {
    schemaVersion: "1.0.0",
    bundleId: "test-bundle",
    collectedAt: "2026-10-31T23:12:15Z",
    cluster: "kind-spectral",
    namespace: "haunted",
    pod: { name: "p", uid: "u", node: "n", labels: { run: "p" }, ownerReferences: [] },
    trigger: "container_terminated",
    missingEvidence: [],
    redaction: { rulesVersion: "0.0.0", redactedCount: 0 },
    ...over,
    evidence,
    manifest: {
      algorithm: "sha256",
      entries: evidence.map((e) => ({ evidenceId: e.id, sha256: hashContent(e.content) })),
    },
  };
}

export function buildItem(id: string, kind: EvidenceItem["kind"], content: string): EvidenceItem {
  return { id, kind, source: "src", capturedAt: "2026-10-31T23:12:10Z", timing: "unknown", content };
}
