import { REMOVED_REASON, type MissingEvidence } from "@spectral/schema";
import { burnedWording } from "../domain/burnedWording.js";
import { ToeTag } from "./ToeTag.js";
import "./EvidenceBoard.css";

export const BURNED_TEXT = "burned by you · ask again to see what changes";

/** One burned item in the Gone list: struck id, name, reason and a "burned" tag (Req 8.13). */
export function BurnedGrave({ id, name }: { id: string; name: string }) {
  return (
    <li className="empty-grave empty-grave--burned" data-burned-id={id}>
      <span className="empty-grave-kind">{id}</span>
      <span className="empty-grave-body">
        <span className="empty-grave-name">{name}</span>
        <span className="empty-grave-reason">{BURNED_TEXT}</span>
      </span>
      <ToeTag tone="ember">burned</ToeTag>
    </li>
  );
}

/** One missing-evidence record: struck kind, reason and a "missing" tag (Req 8.13). A dashed row in the Gone list. */
export function EmptyGrave({ record }: { record: MissingEvidence }) {
  const burned = record.reason === REMOVED_REASON;
  return (
    <li className={burned ? "empty-grave empty-grave--burned" : "empty-grave"} data-burned={burned ? "true" : undefined}>
      <span className="empty-grave-kind">{record.kind}</span>
      <span className="empty-grave-body">
        <span className="empty-grave-reason">{burned ? BURNED_TEXT : burnedWording(record.reason)}</span>
      </span>
      <ToeTag tone={burned ? "ember" : "plain"}>{burned ? "burned" : "missing"}</ToeTag>
    </li>
  );
}
