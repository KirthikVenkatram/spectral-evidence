import type { EvidenceBundle } from "@spectral/schema";
import { COULD_NOT_CLASSIFY, classifySafely } from "../domain/liveVerdict.js";
import { formatRoute } from "../domain/route.js";

export interface DrawerProps {
  bundle: EvidenceBundle;
}

/** One home-screen entry for one Bundle (3.4, 3.5, 3.7, 3.8). A native button gives click, Enter and Space. */
export function Drawer({ bundle }: DrawerProps) {
  const findings = classifySafely(bundle);
  const unclassified = findings.cannotEstablish.includes(COULD_NOT_CLASSIFY as never);
  const open = () => {
    window.location.hash = formatRoute({ kind: "incident", bundleId: bundle.bundleId });
  };
  return (
    <li className="drawer-item">
      <button type="button" className="drawer" onClick={open}>
        <span className="drawer-pod">{bundle.pod.name}</span>
        <dl className="drawer-meta">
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
              <span className="drawer-verdict">{findings.verdict}</span>
              {unclassified ? <span className="drawer-note"> ({COULD_NOT_CLASSIFY})</span> : null}
            </dd>
          </div>
          <div>
            <dt>Collected</dt>
            <dd>
              <time dateTime={bundle.collectedAt}>{bundle.collectedAt}</time>
            </dd>
          </div>
        </dl>
      </button>
    </li>
  );
}
