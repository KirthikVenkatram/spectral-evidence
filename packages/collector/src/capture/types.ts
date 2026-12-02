import type { EvidenceItem, MissingEvidence } from "@spectral/schema";

/** Output of every capturer. IDs are assigned later, in capture order, by the assembler. */
export interface CaptureResult {
  evidence: Omit<EvidenceItem, "id">[];
  missing: MissingEvidence[];
}
