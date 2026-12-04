import type { ReactNode } from "react";
import type { EvidenceBundle } from "@spectral/schema";
import { caseStats } from "../domain/caseStats.js";
import { incidentTime } from "../domain/incidentTime.js";
import { formatHm } from "../domain/time.js";
import { formatRoute } from "../domain/route.js";
import { useLocalMode } from "../data/LocalModeContext.js";
import { ToeTag } from "./ToeTag.js";
import { VerdictTile } from "./VerdictTile.js";
import "./IncidentHeader.css";

export interface IncidentHeaderProps {
  /** The loaded bundle: title, eyebrow and facts. */
  bundle: EvidenceBundle;
  /** The Working_Bundle: counts and verdict follow burns. */
  working: EvidenceBundle;
  /** 1-based position of the bundle in the home sort order. */
  caseNumber: number;
  burnedCount: number;
  onRestoreAll: () => void;
  /** The timeline strip. It sits beside the verdict tile from 1100px and below it on narrow screens. */
  timeline?: ReactNode;
}

const HOME = formatRoute({ kind: "home" });

/** Breadcrumb bar, eyebrow, title, chips and verdict tile (Req 3). */
export function IncidentHeader({ bundle, working, caseNumber, burnedCount, onRestoreAll, timeline }: IncidentHeaderProps) {
  const local = useLocalMode();
  const time = incidentTime(bundle);
  const stats = caseStats(working);
  const hasBurned = burnedCount > 0;
  return (
    <>
      <header className="incident-bar panel">
        <span className="incident-bar__glow" aria-hidden="true" />
        <nav aria-label="Breadcrumb" className="incident-bar__nav">
          <span className="incident-bar__logo" aria-hidden="true" />
          <a href={HOME} className="incident-bar__brand hit">
            Spectral Evidence
          </a>
          <span aria-hidden="true">/</span>
          <a
            href={HOME}
            className="incident-bar__crumb hit"
            aria-label={local ? "Your bundle, back to the morgue" : "Cases, back to the morgue"}
          >
            {local ? "Your bundle" : "Cases"}
          </a>
          <span aria-hidden="true">/</span>
          <span className="incident-bar__current" aria-current="page">
            {bundle.pod.name}
          </span>
        </nav>
        <div className="incident-bar__actions">
          <span className="live-pill">
            <span className="live-pill__dot" aria-hidden="true" />
            rules running in your browser
          </span>
          <button type="button" className="btn btn--ghost incident-bar__restore hit" onClick={onRestoreAll} disabled={!hasBurned}>
            {hasBurned ? `Restore all (${burnedCount} burned)` : "Restore all"}
          </button>
        </div>
      </header>

      <section className="incident-title">
        <div className="incident-title__main">
          <div className="incident-title__eyebrow">
            {local ? "YOUR BUNDLE" : `CASE ${String(caseNumber).padStart(3, "0")}`} · {bundle.namespace.toUpperCase()} ·{" "}
            {bundle.cluster.toUpperCase()}
          </div>
          <h1 tabIndex={-1} className="incident-title__h1">
            {bundle.pod.name}{" "}
            <span className="accent">
              {time.kind === "died" ? "died at" : "captured at"}{" "}
              <time dateTime={time.iso} title={time.iso}>
                {formatHm(time.iso)}
              </time>
            </span>
          </h1>
          <ul className="chips" aria-label="Case facts">
            <li>
              <ToeTag tone="ember">{bundle.trigger}</ToeTag>
            </li>
            {local ? (
              <li>
                <ToeTag tone="plain">local bundle</ToeTag>
              </li>
            ) : null}
            <li>
              <ToeTag tone="plain">
                {stats.present} evidence · {stats.missing} missing
              </ToeTag>
            </li>
            <li>
              <ToeTag tone="mint">{stats.redacted} secrets redacted</ToeTag>
            </li>
          </ul>
        </div>
        <VerdictTile bundle={working} />
        {timeline ? <div className="incident-title__timeline">{timeline}</div> : null}
      </section>

      <dl className="visually-hidden">
        <dt>Pod</dt>
        <dd>{bundle.pod.name}</dd>
        <dt>Namespace</dt>
        <dd>{bundle.namespace}</dd>
        <dt>Trigger</dt>
        <dd>{bundle.trigger}</dd>
        <dt>Cluster</dt>
        <dd>{bundle.cluster}</dd>
        <dt>Collected at</dt>
        <dd>
          <time dateTime={bundle.collectedAt}>{bundle.collectedAt}</time>
        </dd>
      </dl>
    </>
  );
}
