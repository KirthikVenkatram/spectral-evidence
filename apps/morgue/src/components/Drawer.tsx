import type { EvidenceBundle } from "@spectral/schema";
import { caseStats, evidenceShare, verdictTone } from "../domain/caseStats.js";
import { COULD_NOT_CLASSIFY, classifySafely } from "../domain/liveVerdict.js";
import { formatRoute } from "../domain/route.js";
import { formatHm } from "../domain/time.js";

export interface DrawerProps {
  bundle: EvidenceBundle;
  /** Zero-based position in the home sort order. Shown as the tag "00N". */
  index?: number;
  /** True for the Grimstone pick. Shown as "FEATURED · 00N". */
  featured?: boolean;
}

/**
 * One home-screen Case_Card for one Bundle (Req 11.7, 11.8). A native button gives click, Enter and Space.
 * The `dl` carries the facts for assistive technology. The visual layer repeats them in the Mockup
 * layout and is `aria-hidden`, so nothing is read twice.
 */
export function Drawer({ bundle, index, featured = false }: DrawerProps) {
  const findings = classifySafely(bundle);
  const unclassified = findings.cannotEstablish.includes(COULD_NOT_CLASSIFY as never);
  const stats = caseStats(bundle);
  const total = stats.present + stats.missing;
  const tag = index === undefined ? "" : `${featured ? "FEATURED · " : ""}${String(index + 1).padStart(3, "0")}`;
  const open = () => {
    window.location.hash = formatRoute({ kind: "incident", bundleId: bundle.bundleId });
  };
  return (
    <li className="drawer-item">
      <button type="button" className="drawer" onClick={open}>
        <span className="drawer-top" aria-hidden="true">
          <span className="drawer-tag">{tag}</span>
          <span className={`drawer-verdict drawer-verdict--${verdictTone(findings.verdict)}`}>{findings.verdict}</span>
        </span>
        <span className="drawer-pod">{bundle.pod.name}</span>
        <span className="drawer-line" aria-hidden="true">
          {bundle.namespace} · {bundle.trigger}
        </span>
        <span className="drawer-evidence" aria-hidden="true">
          <span className="drawer-bar">
            <span className="drawer-bar__fill" style={{ width: `${evidenceShare(stats)}%` }} />
          </span>
          <span className="drawer-count">
            {stats.present} / {total}
          </span>
        </span>
        <span className="drawer-line" aria-hidden="true">
          collected {formatHm(bundle.collectedAt)} UTC
        </span>
        {unclassified ? (
          <span className="drawer-note" aria-hidden="true">
            {COULD_NOT_CLASSIFY}
          </span>
        ) : null}
        <dl className="visually-hidden">
          <div>
            <dt>Namespace</dt>
            <dd>{bundle.namespace}</dd>
          </div>
          <div>
            <dt>Trigger</dt>
            <dd>{bundle.trigger}</dd>
          </div>
          <div>
            <dt>Verdict</dt>
            <dd>
              {findings.verdict}
              {unclassified ? ` (${COULD_NOT_CLASSIFY})` : null}
            </dd>
          </div>
          <div>
            <dt>Collected</dt>
            <dd>
              <time dateTime={bundle.collectedAt}>{bundle.collectedAt}</time>
            </dd>
          </div>
          <div>
            <dt>Evidence</dt>
            <dd>
              {stats.present} of {total}
            </dd>
          </div>
        </dl>
      </button>
    </li>
  );
}
