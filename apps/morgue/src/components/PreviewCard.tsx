import { useMemo } from "react";
import type { EvidenceBundle } from "@spectral/schema";
import { dialFontSize } from "../domain/dialFont.js";
import { previewSample } from "../domain/previewSample.js";
import { LevelBadge } from "./LevelBadge.js";

export interface PreviewCardProps {
  /** The case the preview is computed from (the Grimstone pick). Null when there is no case. */
  bundle: EvidenceBundle | null;
}

/** Sample Evidence Challenge on the hero, computed live with the real classifier and `burn` (Req 11.5). */
export function PreviewCard({ bundle }: PreviewCardProps) {
  const sample = useMemo(() => {
    if (!bundle) return null;
    try {
      return previewSample(bundle);
    } catch {
      return null;
    }
  }, [bundle]);

  return (
    <aside className="preview" aria-label="Sample Evidence Challenge">
      <div className="preview__inner">
        <div className="preview__head">
          <span>{bundle ? bundle.pod.name : "No case loaded"}</span>
          {bundle ? <span className="preview__ns">{bundle.namespace}</span> : null}
        </div>
        {sample ? (
          <>
            <div className="preview__body">
              <div className="preview__dial">
                <div className="preview__ring" aria-hidden="true" />
                <div className="preview__disc" style={{ fontSize: `${dialFontSize(sample.verdict)}px` }}>
                  {sample.verdict}
                </div>
              </div>
              <div className="preview__answer">
                <span className="preview__label">The first claim</span>
                <span className="preview__claim">{sample.claimText}</span>
                {sample.level ? <LevelBadge level={sample.level} /> : null}
              </div>
            </div>
            {sample.burns.length > 0 ? (
              <ul className="preview__burns" aria-label="Sample burns">
                {sample.burns.map((b) => (
                  <li key={b.evidenceId}>
                    <span>
                      Burn <span className="preview__id">{b.evidenceId}</span>
                    </span>
                    <span aria-hidden="true">→</span>
                    <span className="preview__effect">{b.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="preview__empty">The spirits could not compute a sample for this case.</p>
        )}
      </div>
    </aside>
  );
}
