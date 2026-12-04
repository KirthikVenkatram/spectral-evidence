import { useRef } from "react";
import { useMorgueData } from "../data/DataContext.js";
import { pickGrimstone } from "../domain/caseStats.js";
import { drawerSort } from "../domain/liveVerdict.js";
import { formatRoute } from "../domain/route.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { Drawer } from "./Drawer.js";
import { HomeHeader } from "./HomeHeader.js";
import { PreviewCard } from "./PreviewCard.js";
import "./HomeScreen.css";

interface Step {
  label: string;
  tone: "teal" | "violet" | "rose";
  title: string;
  text: string;
}

const STEPS: Step[] = [
  {
    label: "01 · Capture",
    tone: "teal",
    title: "Evidence before it expires",
    text: "A read-only collector saves status, logs, events, rollout and node conditions, hashes each item and redacts secrets.",
  },
  {
    label: "02 · Classify",
    tone: "violet",
    title: "Rules decide certainty",
    text: "Deterministic rules reach the verdict and set the ceiling: confirmed, probable or hypothesis. They run right in your browser.",
  },
  {
    label: "03 · Interrogate",
    tone: "rose",
    title: "AI that can't overclaim",
    text: "The model explains in plain words. Every quote must exist verbatim, and it can never be surer than the rules.",
  },
];

/**
 * Home screen (Req 11). Contract: no props, reads `bundles` from `useMorgueData()`,
 * renders exactly one `<h1 tabIndex={-1}>` because `App` focuses it on route change.
 */
export function HomeScreen() {
  const { bundles } = useMorgueData();
  const reduced = useReducedMotion();
  const sorted = [...bundles].sort(drawerSort);
  const grimstone = pickGrimstone(sorted);
  const casesRef = useRef<HTMLElement>(null);
  const casesHeadingRef = useRef<HTMLHeadingElement>(null);
  const howRef = useRef<HTMLElement>(null);
  const howHeadingRef = useRef<HTMLHeadingElement>(null);

  // Scroll and focus only. `location.hash` is left alone (11.4).
  const scrollTo = (section: HTMLElement | null, heading: HTMLElement | null) => {
    section?.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "start" });
    heading?.focus({ preventScroll: true });
  };

  const openGrimstone = () => {
    if (!grimstone) return;
    window.location.hash = formatRoute({ kind: "incident", bundleId: grimstone.bundleId });
  };

  return (
    <div className="home" data-motion={reduced ? "off" : "on"}>
      <HomeHeader
        onScrollToHow={() => scrollTo(howRef.current, howHeadingRef.current)}
        onScrollToCases={() => scrollTo(casesRef.current, casesHeadingRef.current)}
      />

      <section className="hero" aria-label="Introduction">
        <div className="hero__copy rise">
          <span className="hero__badge">Kubernetes incident forensics · Kiroween 2026</span>
          <h1 tabIndex={-1} className="hero__title">
            No spectral evidence.{" "}
            <br />
            <span className="accent">Only what the pod left behind.</span>
          </h1>
          <p className="hero__lead">
            Capture a dead pod's last evidence, then ask why it died. Every answer quotes the evidence word for word,
            and when the evidence is gone, the spirits go silent.
          </p>
          <div className="hero__actions">
            <button type="button" className="btn btn--primary hero__primary" onClick={openGrimstone} disabled={!grimstone}>
              Open the Grimstone case
            </button>
            <button
              type="button"
              className="btn btn--ghost hero__ghost"
              onClick={() => scrollTo(casesRef.current, casesHeadingRef.current)}
            >
              Browse cases
            </button>
          </div>
        </div>
        <div className="hero__preview rise rise--late">
          <PreviewCard bundle={grimstone} />
        </div>
      </section>

      <section id="cases" ref={casesRef} className="cases" aria-labelledby="cases-heading">
        <div className="cases__head">
          <h2 id="cases-heading" ref={casesHeadingRef} tabIndex={-1}>
            The morgue
          </h2>
          <span className="cases__caption">
            {sorted.length} {sorted.length === 1 ? "case" : "cases"} · captured from a local kind demo cluster
          </span>
        </div>
        <p className="home-instruction">Open a drawer to question the spirits</p>
        <ul className="drawer-list">
          {sorted.map((b, i) => (
            <Drawer key={b.bundleId} bundle={b} index={i} featured={b === grimstone} />
          ))}
        </ul>
      </section>

      <section id="how" ref={howRef} className="how" aria-labelledby="how-heading">
        <h2 id="how-heading" ref={howHeadingRef} tabIndex={-1} className="visually-hidden">
          How it works
        </h2>
        <ol className="home-steps" aria-label="How it works">
          {STEPS.map((s) => (
            <li key={s.label} className="step">
              <span className={`step__label step__label--${s.tone}`}>{s.label}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <footer className="home-footer">
        <span>Open source · MIT · $0 to run</span>
        <span>Your evidence never leaves your machine</span>
        <span>Built with Kiro for Kiroween 2026</span>
      </footer>
    </div>
  );
}
