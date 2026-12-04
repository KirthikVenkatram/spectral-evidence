import type { CSSProperties } from "react";
import type { EvidenceBundle } from "@spectral/schema";
import { caseStats, evidenceShare } from "../domain/caseStats.js";
import { COULD_NOT_CLASSIFY, classifySafely } from "../domain/liveVerdict.js";
import { formatRoute } from "../domain/route.js";
import { formatHm } from "../domain/time.js";

export interface DrawerProps {
  bundle: EvidenceBundle;
  /** Zero-based position in the home sort order. Shown as "CASE 00N". */
  index?: number;
  /** True for the Featured_Case. Gets the amber border and the "Featured" label. */
  featured?: boolean;
}

/** Resting tilt of the hanging tag, cycled by position so neighbours differ. Static here. */
const RESTING_ANGLES = [-1.2, 0.8, -0.6, 1] as const;

/**
 * One home-screen Case_Card for one Bundle (Req 4.1, 4.2, 4.3, 4.5). A native button gives click,
 * Enter and Space. The `dl` carries the facts for assistive technology. The visual toe tag repeats
 * them and is `aria-hidden`, so nothing is read twice.
 */
export function Drawer({ bundle, index, featured = false }: DrawerProps) {
  const findings = classifySafely(bundle);
  const unclassified = findings.cannotEstablish.includes(COULD_NOT_CLASSIFY as never);
  const stats = caseStats(bundle);
  const total = stats.present + stats.missing;
  const caseLabel = index === undefined ? "" : `CASE ${String(index + 1).padStart(3, "0")}`;
  const tagStyle =
    index === undefined
      ? undefined
      : ({ "--drawer-rot": `${RESTING_ANGLES[index % RESTING_ANGLES.length]}deg` } as CSSProperties);
  const open = () => {
    window.location.hash = formatRoute({ kind: "incident", bundleId: bundle.bundleId });
  };
  return (
    <li className="drawer-item">
      <button type="button" className={`drawer${featured ? " drawer--featured" : ""}`} onClick={open}>
        <span className="drawer-top" aria-hidden="true">
          <span className="drawer-tag">{caseLabel}</span>
          <span className="drawer-handle" />
        </span>
        {featured ? <span className="drawer-featured">Featured · the Grimstone case</span> : null}
        <svg className="drawer-string" aria-hidden="true" width="40" height="22" viewBox="0 0 40 22" fill="none" strokeWidth="1.2">
          <path d="M20 0 C14 8 8 12 10 22 M20 0 C26 8 32 12 30 22" />
        </svg>
        <span className="drawer-face" style={tagStyle}>
          <span className="drawer-hole" aria-hidden="true" />
          <span className="drawer-verdict" aria-hidden="true">
            {findings.verdict}
          </span>
          <span className="drawer-pod">{bundle.pod.name}</span>
          <span className="drawer-line" aria-hidden="true">
            {bundle.namespace} · {bundle.trigger}
          </span>
          <span className="drawer-evidence" aria-hidden="true">
            <span className="drawer-evidence__row">
              <span>evidence</span>
              <span className="drawer-count">
                {stats.present} / {total}
              </span>
            </span>
            <span className="drawer-bar">
              <span className="drawer-bar__fill" style={{ width: `${evidenceShare(stats)}%` }} />
            </span>
            <span className="drawer-line drawer-line--mono">collected {formatHm(bundle.collectedAt)} UTC</span>
          </span>
          {unclassified ? (
            <span className="drawer-note" aria-hidden="true">
              {COULD_NOT_CLASSIFY}
            </span>
          ) : null}
        </span>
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
