import { REMOVED_REASON, type MissingEvidence } from "@spectral/schema";
import "./EvidenceBoard.css";

export const BURNED_TEXT = "burned in Evidence Challenge";

/** One missing-evidence record: kind and reason (Req 6.4, 6.7). A dashed row in the Gone section. */
export function EmptyGrave({ record }: { record: MissingEvidence }) {
  const burned = record.reason === REMOVED_REASON;
  return (
    <li className="empty-grave" data-burned={burned ? "true" : undefined}>
      <span className="empty-grave-kind">{record.kind}</span>
      <span className="empty-grave-reason">{burned ? BURNED_TEXT : record.reason}</span>
    </li>
  );
}
