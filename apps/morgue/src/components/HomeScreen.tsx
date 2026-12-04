import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useMorgueData } from "../data/DataContext.js";
import { pickGrimstone } from "../domain/caseStats.js";
import { drawerSort } from "../domain/liveVerdict.js";
import { formatRoute } from "../domain/route.js";
import { useHoverCapable } from "../hooks/useHoverCapable.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { AmbientFog } from "./AmbientFog.js";
import { Drawer } from "./Drawer.js";
import { DustMotes } from "./DustMotes.js";
import { HomeHeader } from "./HomeHeader.js";
import { LocalBundleSection } from "./LocalBundleSection.js";
import { PreviewCard } from "./PreviewCard.js";
import "./HomeScreen.css";

interface Step {
  numeral: string;
  title: string;
  text: string;
  icon: ReactNode;
}

const ICON_PROPS = {
  "aria-hidden": true,
  width: 44,
  height: 44,
  viewBox: "0 0 48 48",
  fill: "none",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const STEPS: Step[] = [
  {
    numeral: "I · 01",
    title: "Capture",
    text: "The collector keeps what the dead pod left: status, logs, events, rollout and node conditions. Secrets are redacted first.",
    icon: (
      <svg {...ICON_PROPS} className="step__icon">
        <path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z" />
        <circle cx="24" cy="24" r="6" />
        <circle cx="24" cy="24" r="1.5" className="step__icon-dot" stroke="none" />
      </svg>
    ),
  },
  {
    numeral: "II · 02",
    title: "Classify",
    text: "Deterministic rules weigh the evidence, give a verdict, and set how certain any answer may be.",
    icon: (
      <svg {...ICON_PROPS} className="step__icon">
        <path d="M24 6v36M10 14h28M10 14l-6 12h12zM38 14l-6 12h12z" />
        <path d="M16 42h16" />
      </svg>
    ),
  },
  {
    numeral: "III · 03",
    title: "Interrogate",
    text: "Ask a question. Every quote must exist verbatim. Burn evidence and watch the certainty fall.",
    icon: (
      <svg {...ICON_PROPS} viewBox="0 0 56 64" width={40} height={46} strokeWidth={2.4} className="step__icon">
        <path d="M28 3 C45 14 54 30 52 44 C50 56 40 61 28 61 C16 61 6 56 4 44 C2 30 11 14 28 3 Z" />
        <circle cx="28" cy="31" r="9" className="step__icon-lens" />
      </svg>
    ),
  },
];

/**
 * Home screen. Contract: no props, reads `bundles` from `useMorgueData()`,
 * renders exactly one `<h1 tabIndex={-1}>` because `App` focuses it on route change.
 */
export function HomeScreen() {
  const { bundles } = useMorgueData();
  const reduced = useReducedMotion();
  const hoverCapable = useHoverCapable();
  const lightEnabled = hoverCapable && !reduced;
  const lightRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const sorted = [...bundles].sort(drawerSort);
  const grimstone = pickGrimstone(sorted);
  const casesRef = useRef<HTMLElement>(null);
  const casesHeadingRef = useRef<HTMLHeadingElement>(null);
  const localRef = useRef<HTMLElement>(null);
  const localHeadingRef = useRef<HTMLHeadingElement>(null);
  const howRef = useRef<HTMLElement>(null);
  const howHeadingRef = useRef<HTMLHeadingElement>(null);

  // Cursor light: one rAF per frame writes --mx/--my on the element. No React state per move (Req 15.1).
  const onHeroPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!lightEnabled || rafRef.current !== null) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = rect.width > 0 ? ((e.clientX - rect.left) / rect.width) * 100 : 50;
      const my = e.clientY - rect.top;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        lightRef.current?.style.setProperty("--mx", `${mx}%`);
        lightRef.current?.style.setProperty("--my", `${my}px`);
      });
    },
    [lightEnabled],
  );
  const onHeroPointerEnter = useCallback(() => {
    if (lightEnabled && lightRef.current) lightRef.current.dataset.active = "true";
  }, [lightEnabled]);
  const onHeroPointerLeave = useCallback(() => {
    if (lightRef.current) lightRef.current.dataset.active = "false";
  }, []);
  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    },
    [],
  );

  // A file dropped outside the drop zone must not make the browser open it and leave the app.
  // Document level, home only, and nothing else happens: no state, no reading of the file.
  useEffect(() => {
    const stray = (e: DragEvent) => {
      if (!Array.from(e.dataTransfer?.types ?? []).includes("Files")) return;
      if (e.target instanceof Element && e.target.closest(".local-drop")) return;
      e.preventDefault();
    };
    document.addEventListener("dragover", stray);
    document.addEventListener("drop", stray);
    return () => {
      document.removeEventListener("dragover", stray);
      document.removeEventListener("drop", stray);
    };
  }, []);
  // Scroll and focus only. `location.hash` is left alone.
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
      <AmbientFog />
      <DustMotes />
      <HomeHeader
        onScrollToHow={() => scrollTo(howRef.current, howHeadingRef.current)}
        onScrollToCases={() => scrollTo(casesRef.current, casesHeadingRef.current)}
        onScrollToLocal={() => scrollTo(localRef.current, localHeadingRef.current)}
      />

      <section
        className="hero"
        aria-label="Introduction"
        onPointerMove={onHeroPointerMove}
        onPointerEnter={onHeroPointerEnter}
        onPointerLeave={onHeroPointerLeave}
      >
        {lightEnabled && <div ref={lightRef} className="hero__light" data-active="false" aria-hidden="true" />}
        <div className="hero__copy rise">
          <span className="hero__badge">
            <span className="hero__badge-dot" aria-hidden="true" />
            Kubernetes incident forensics · Kiroween 2026
            <span className="hero__badge-dot" aria-hidden="true" />
          </span>
          <h1 tabIndex={-1} className="hero__title">
            No spectral evidence.{" "}
            <br />
            <span className="accent">Only what the pod left behind.</span>
          </h1>
          <p className="hero__lead">
            A collector captures a dead pod's status, logs, events, rollout and node conditions. Rules set the verdict
            and how certain any answer may be. Then we ask the spirits, and every word they quote must exist in the
            evidence.
          </p>
          <div className="hero__actions">
            <button type="button" className="btn btn--primary hero__primary" onClick={openGrimstone} disabled={!grimstone}>
              <svg aria-hidden="true" width="16" height="18" viewBox="0 0 16 20" fill="none" className="hero__candle">
                <path d="M8 1c1.5 2 3 3.4 3 5.2A3 3 0 0 1 5 6.2C5 4.6 6.5 3 8 1z" fill="currentColor" />
                <rect x="4.5" y="9" width="7" height="10" rx="1" fill="currentColor" />
              </svg>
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
          <PreviewCard bundle={grimstone} index={grimstone ? sorted.indexOf(grimstone) : undefined} />
        </div>
      </section>

      <section id="cases" ref={casesRef} className="cases" aria-labelledby="cases-heading">
        <div className="cases__head">
          <h2 id="cases-heading" ref={casesHeadingRef} tabIndex={-1}>
            The morgue
          </h2>
          <span className="cases__caption">
            {sorted.length} {sorted.length === 1 ? "case" : "cases"} · pick a drawer
          </span>
        </div>
        <p className="home-instruction visually-hidden">Open a drawer to question the spirits</p>
        <ul className="drawer-list">
          {sorted.map((b, i) => (
            <Drawer key={b.bundleId} bundle={b} index={i} featured={b === grimstone} />
          ))}
        </ul>
      </section>

      <LocalBundleSection ref={localRef} headingRef={localHeadingRef} />
      <section id="how" ref={howRef} className="how" aria-labelledby="how-heading">
        <h2 id="how-heading" ref={howHeadingRef} tabIndex={-1} className="how__title">
          How it works
        </h2>
        <ol className="home-steps" aria-label="How it works">
          {STEPS.map((s) => (
            <li key={s.numeral} className="step">
              <span className="step__label">{s.numeral}</span>
              {s.icon}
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
