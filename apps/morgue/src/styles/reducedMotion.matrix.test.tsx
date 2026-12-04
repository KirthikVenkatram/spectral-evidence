import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { AmbientFog } from "../components/AmbientFog.js";
import { DustMotes, MOTE_COUNT } from "../components/DustMotes.js";
import { IncidentPage, THREAD_RESTORE_DELAY_MS } from "../components/IncidentPage.js";
import { DataContext } from "../data/DataContext.js";
import { burnName } from "../testing/burn.js";
import { Aurora } from "../components/Aurora.js";
import { CertaintyMeter } from "../components/CertaintyMeter.js";
import { EvidenceBoard } from "../components/EvidenceBoard.js";
import { OuijaBoard } from "../components/OuijaBoard.js";
import { ThreadOverlay } from "../components/ThreadOverlay.js";
import { citedIdSet } from "../domain/claimSource.js";
import { bundleByPod, capturedBundles, publicAnswer, publicAnswerIndex, publicLoader } from "../testing/fixtures.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";

// Feature: morgue-ui-redesign, task 15.3: reduced-motion matrix.
// **Validates: Requirements 10.8, 2.6, 3.8, 6.12, 7.12, 11.10**

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");
const theme = read("./theme.css");
const css = {
  aurora: read("../components/Aurora.css"),
  ouija: read("../components/OuijaBoard.css"),
  board: read("../components/EvidenceBoard.css"),
  home: read("../components/HomeScreen.css"),
  header: read("../components/IncidentHeader.css"),
  certainty: read("../components/CertaintyMeter.css"),
  fog: read("../components/AmbientFog.css"),
  motes: read("../components/DustMotes.css"),
  burn: read("../components/BurnFx.css"),
  incident: read("../components/IncidentPage.css"),
  parchment: read("../components/Parchment.css"),
  change: read("../components/ChangeSummary.css"),
};
const motion = read("./motion.css");

beforeEach(() => setReducedMotion(true));
afterEach(() => {
  cleanup();
  clearMatchMedia();
  vi.useRealTimers();
});

/** The body of the global reduced-motion block. */
const globalBlock = /@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*?)\n}\s*$/m.exec(theme)?.[1] ?? "";

describe("reduced motion: CSS-only animations are switched off by the global block", () => {
  // Each entry: element, the stylesheet that animates it, and the declaration that animates it.
  const cssOnly: Array<[string, string, RegExp]> = [
    // The Primary_Button no longer sweeps (Requirement 2.4); the flicker keyframe replaces it as a theme animation.
    ["flicker keyframe", read("./motion.css"), /@keyframes flicker\b/],
    ["live dot", css.header, /\.live-pill__dot\s*{[^}]*animation:\s*pulse-mint/],
    ["cited-card pulse", css.board, /\.evidence-card\[data-cited="true"\]\s*{[^}]*animation:\s*pulse/],
    ["home rise", css.home, /\.rise\s*{[^}]*animation:\s*rise/],
    ["hover lift", css.home, /\.drawer\s*{[^}]*transition:[^;]*transform/],
    ["certainty meter fill", css.certainty, /transition:\s*background\b/],
    ["aurora drift", css.aurora, /animation:\s*aurora/],
  ];

  it.each(cssOnly)("%s exists as a CSS animation or transition", (_name, sheet, pattern) => {
    expect(sheet).toMatch(pattern);
  });

  it("the global block disables every animation and transition on every element", () => {
    expect(globalBlock).toMatch(/(^|\s)\*,/);
    expect(globalBlock).toMatch(/\*::before/);
    expect(globalBlock).toMatch(/\*::after/);
    expect(globalBlock).toMatch(/animation:\s*none !important/);
    expect(globalBlock).toMatch(/transition:\s*none !important/);
  });

  it("the cited-card pulse has its own reduced-motion rule too", () => {
    expect(css.board).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*{\s*\.evidence-card\[data-cited="true"\]\s*{\s*animation:\s*none/,
    );
  });

  it("the data-motion=off rules cover the aurora, dial, home rise and hover lift", () => {
    expect(css.aurora).toMatch(/\.aurora-root\[data-motion="off"\] \.aurora\s*{[^}]*animation:\s*none/);
    expect(css.home).toMatch(/\.home\[data-motion="off"\] \.rise\s*{[^}]*animation:\s*none/);
    expect(css.home).not.toContain(".preview__ring");
    expect(css.home).toMatch(/\.home\[data-motion="off"\] \.drawer\s*{[^}]*transition:\s*none/);
    expect(css.home).toMatch(/\.home\[data-motion="off"\] \.drawer:hover[^{]*{[^}]*transform:\s*none/);
  });
});

describe("reduced motion: components report data-motion=off and still render state at once", () => {
  it("Aurora, both variants (2.6)", () => {
    for (const variant of ["home", "incident"] as const) {
      const { unmount } = render(<Aurora variant={variant} />);
      expect(screen.getByTestId("aurora")).toHaveAttribute("data-motion", "off");
      expect(screen.getByTestId("aurora-a")).toBeInTheDocument();
      expect(screen.getByTestId("aurora-b")).toBeInTheDocument();
      unmount();
    }
  });

  it("Dial ring, lens and lit letters (7.12): word, lens position and lit letters are final at once", () => {
    render(<OuijaBoard verdictWord="OOM" askCount={1} summary="probable, by E009" />);
    expect(document.querySelector(".ouija")).toHaveAttribute("data-motion", "off");
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "done");
    expect(screen.getByTestId("ouija-text")).toHaveTextContent("OOM");
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "M");
    expect(document.querySelectorAll(".dial__char--lit")).toHaveLength(2);
    expect(screen.getByTestId("ouija-summary")).toHaveTextContent("probable, by E009");
  });

  it("Certainty meter (8.x): the final fill renders at once", () => {
    const { rerender } = render(<CertaintyMeter level="hypothesis" />);
    expect(screen.getByTestId("certainty-meter")).toHaveAttribute("data-filled", "1");
    rerender(<CertaintyMeter level="confirmed" />);
    expect(screen.getByTestId("certainty-meter")).toHaveAttribute("data-filled", "3");
    expect(document.querySelectorAll(".certainty__segment--on")).toHaveLength(3);
  });

  describe("Evidence board dissolve (6.12)", () => {
    const bundle = bundleByPod("payments-worker-744897fb67-rqszf");
    const index = publicAnswerIndex();
    const full = publicAnswer(index.find((e) => e.bundleId === bundle.bundleId && e.removedEvidenceId === null)!.file);
    const claims = full.answer.claims;
    const cited = citedIdSet(claims);
    const burned = { ...bundle, evidence: bundle.evidence.filter((e) => e.id !== "E001") };

    it("plays no ghost, sets no timer, and the Gone row is present at once", () => {
      vi.useFakeTimers();
      const view = render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} />);
      expect(screen.getByLabelText("Evidence board")).toHaveAttribute("data-motion", "off");
      const timers = vi.getTimerCount();
      act(() => {
        view.rerender(<EvidenceBoard bundle={burned} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} />);
      });
      expect(screen.queryByTestId("dissolve-layer")).toBeNull();
      expect(screen.queryByTestId("dissolve-ghost")).toBeNull();
      expect(vi.getTimerCount()).toBeLessThanOrEqual(timers);
      expect(document.querySelector('[data-burned-id="E001"]')).not.toBeNull();
      expect(document.querySelector('[data-evidence-id="E001"]')).toBeNull();
    });
  });

  describe("Thread overlay (10.x)", () => {
    const originalRect = Element.prototype.getBoundingClientRect;
    const originalRO = globalThis.ResizeObserver;
    beforeEach(() => {
      Element.prototype.getBoundingClientRect = function (this: Element) {
        const [left = 0, top = 0, width = 0, height = 0] = (this.getAttribute("data-box") ?? "").split(",").map(Number);
        return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
      };
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    });
    afterEach(() => {
      Element.prototype.getBoundingClientRect = originalRect;
      globalThis.ResizeObserver = originalRO;
    });

    it("is marked off and draws every thread at once", () => {
      render(
        <div data-box="0,0,1000,600">
          <article data-evidence-id="E001" data-cited="true" data-box="0,0,300,80" />
          <article data-evidence-id="E002" data-cited="true" data-box="0,100,300,80" />
          <div data-claim-id="C1" data-box="700,200,280,100" />
          <ThreadOverlay claimId="C1" evidenceIds={["E001", "E002"]} />
        </div>,
      );
      expect(screen.getByTestId("thread-overlay")).toHaveAttribute("data-motion", "off");
      expect(document.querySelectorAll("path.thread-overlay__path")).toHaveLength(2);
    });
  });

  describe("Home screen (11.10): rise, hover lift and preview mini board", () => {
    it("marks the home root off and still renders the cases, the preview mini board and the hero at once", async () => {
      const { container } = render(<App loader={publicLoader()} />);
      await screen.findByText("Open a drawer to question the spirits");
      expect(container.querySelector(".home")).toHaveAttribute("data-motion", "off");
      expect(screen.queryByTestId("aurora")).toBeNull();
      expect(container.querySelectorAll(".drawer").length).toBe(capturedBundles().length);
      await waitFor(() => expect(container.querySelector("svg.preview__board")).not.toBeNull());
      expect(container.querySelector(".preview__verdict")?.textContent).toBeTruthy();
      expect(container.querySelector(".rise")).not.toBeNull();
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });
  });
});

// Task 11.1 (Requirements 15, 16, 17.3, 17.5): one case per motion item. Each case has a CSS part
// (the keyframe or transition exists and the global reduced-motion block covers it) and a render part.
describe("reduced motion matrix: Req 15 and 16 motion items", () => {
  const home = async () => {
    const view = render(<App loader={publicLoader()} />);
    await screen.findByText("Open a drawer to question the spirits");
    return view;
  };
  const incident = () => {
    const bundle = bundleByPod("oom-ghost");
    Element.prototype.scrollIntoView = vi.fn();
    const loader = {
      loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
      loadAnswerIndex: async () => ({ ok: true, value: [] }),
      loadAnswer: async () => ({ ok: false }),
    } as never;
    return render(
      <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: [], loader }}>
        <IncidentPage bundle={bundle} />
      </DataContext.Provider>,
    );
  };

  it("the global block covers every item (CSS part shared by all cases)", () => {
    expect(globalBlock).toMatch(/animation:\s*none !important/);
    expect(globalBlock).toMatch(/transition:\s*none !important/);
  });

  it("cursor candle", async () => {
    expect(css.home).toMatch(/\.hero__light\s*{[^}]*transition:\s*opacity/);
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    const { container } = await home();
    expect(container.querySelector(".home")).toHaveAttribute("data-motion", "off");
    expect(container.querySelector(".hero__light")).toBeNull();
    fireEvent.pointerEnter(container.querySelector(".hero")!);
    fireEvent.pointerMove(container.querySelector(".hero")!, { clientX: 40, clientY: 40 });
    expect(raf).not.toHaveBeenCalled();
    raf.mockRestore();
  });

  it("flame flicker (hero accent and board candle)", async () => {
    expect(motion).toMatch(/@keyframes flicker\b/);
    expect(motion).toMatch(/@keyframes candle-flicker\b/);
    expect(css.home).toMatch(/\.home\[data-motion="on"\] \.hero__title \.accent\s*{[^}]*animation:\s*flicker/);
    expect(css.ouija).toMatch(/\.board__candle\s*{[^}]*animation:\s*candle-flicker/);
    const { container } = await home();
    expect(container.querySelector(".home")).toHaveAttribute("data-motion", "off");
    expect(container.querySelector(".hero__title .accent")).not.toBeNull();
    cleanup();
    render(<OuijaBoard verdictWord="OOM" askCount={1} summary="s" />);
    expect(document.querySelector(".ouija")).toHaveAttribute("data-motion", "off");
    expect(document.querySelector(".board__candle")).not.toBeNull();
  });

  it("fog", () => {
    expect(motion).toMatch(/@keyframes drift-a\b/);
    expect(motion).toMatch(/@keyframes drift-b\b/);
    expect(css.fog).toMatch(/animation-name:\s*drift-a/);
    expect(css.fog).toMatch(/\.ambient-fog\[data-motion="off"\] \.ambient-fog__layer\s*{[^}]*animation:\s*none/);
    render(<AmbientFog />);
    expect(screen.getByTestId("ambient-fog")).toHaveAttribute("data-motion", "off");
    expect(screen.getByTestId("ambient-fog-a")).toBeInTheDocument();
    expect(screen.getByTestId("ambient-fog-b")).toBeInTheDocument();
  });

  it("motes", () => {
    expect(motion).toMatch(/@keyframes mote-rise\b/);
    expect(css.motes).toMatch(/animation:\s*mote-rise[^;]*infinite/);
    expect(css.motes).toMatch(/\.dust-motes\[data-motion="off"\] \.dust-mote\s*{[^}]*animation:\s*none/);
    render(<DustMotes />);
    expect(screen.getByTestId("dust-motes")).toHaveAttribute("data-motion", "off");
    expect(screen.getAllByTestId("dust-mote")).toHaveLength(MOTE_COUNT);
  });

  it("mini board teaser", async () => {
    expect(motion).toMatch(/@keyframes preview-hop\b/);
    expect(motion).toMatch(/@keyframes preview-word\b/);
    expect(css.home).toMatch(/\.home\[data-motion="on"\] \.preview__planchette\s*{[^}]*animation:\s*preview-hop/);
    expect(css.home).toMatch(/\.home\[data-motion="on"\] \.preview__word\s*{[^}]*animation:\s*preview-word/);
    const { container } = await home();
    expect(container.querySelector(".home")).toHaveAttribute("data-motion", "off");
    await waitFor(() => expect(container.querySelector("svg.preview__board")).not.toBeNull());
    expect(container.querySelector(".preview__verdict")?.textContent).toBeTruthy();
    expect(container.querySelector(".preview__planchette")).not.toBeNull();
    // Every generated animation rule is scoped to data-motion="on", so none matches under "off".
    const generated = container.querySelector(".preview__board-wrap style")?.textContent ?? "";
    const rules = generated.match(/\.[^{}]+{[^}]*animation:[^}]*}/g) ?? [];
    for (const rule of rules) expect(rule.trim()).toMatch(/^\.home\[data-motion="on"\]/);
  });

  it("toe tags", async () => {
    expect(motion).toMatch(/@keyframes toe-swing\b/);
    expect(css.home).toMatch(
      /\.home\[data-motion="on"\] \.drawer--featured:not\(:hover, :focus-visible\) \.drawer-face\s*{[^}]*animation:\s*toe-swing/,
    );
    expect(css.home).toMatch(/\.drawer:hover \.drawer-face[^{]*{[^}]*transition:/);
    expect(css.home).toMatch(/\.home\[data-motion="off"\] \.drawer-face\s*{[^}]*transition:\s*none/);
    const { container } = await home();
    expect(container.querySelector(".home")).toHaveAttribute("data-motion", "off");
    expect(container.querySelector(".drawer--featured .drawer-face")).not.toBeNull();
  });

  it("breath (header glow)", () => {
    expect(motion).toMatch(/@keyframes pulse-amber\b/);
    expect(css.header).toMatch(/\.incident-bar__glow\s*{[^}]*animation:\s*pulse-amber[^;]*infinite/);
    const { container } = incident();
    const glow = container.querySelector(".incident-bar__glow");
    // The glow has no data-motion attribute: the global block alone switches it off.
    expect(glow).not.toBeNull();
    expect(glow).toHaveAttribute("aria-hidden", "true");
  });

  it("planchette spelling", () => {
    vi.useFakeTimers();
    expect(css.ouija).toMatch(/\.board__planchette-sway\s*{[^}]*animation:\s*sway/);
    expect(motion).toMatch(/@keyframes sway\b/);
    render(<OuijaBoard verdictWord="OOM" askCount={1} summary="probable" />);
    expect(document.querySelector(".ouija")).toHaveAttribute("data-motion", "off");
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "done");
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "M");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("threads", () => {
    expect(motion).toMatch(/@keyframes thread-draw\b/);
    expect(motion).toMatch(/@keyframes thread-dot-in\b/);
    expect(css.incident).toMatch(/\.thread-overlay__path\s*{[^}]*animation:\s*thread-draw/);
    expect(css.incident).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*{\s*\.thread-overlay__path\s*{\s*animation:\s*none;\s*stroke-dashoffset:\s*0/,
    );
    const { container } = incident();
    expect(container.querySelector('[data-testid="thread-overlay"]')).toHaveAttribute("data-motion", "off");
    expect(container.querySelector(".incident__columns")).toHaveAttribute("data-threads", "on");
  });

  it("burn", () => {
    expect(motion).toMatch(/@keyframes burn-spark-rise\b/);
    expect(css.burn).toMatch(/animation:\s*burn-spark-rise[^;]*infinite/);
    expect(css.burn).toMatch(/\.burn-fx\[data-motion="off"\] \*\s*{[^}]*animation:\s*none;[^}]*transition:\s*none/);
    vi.useFakeTimers();
    const { container } = incident();
    fireEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    // No ghost plays, and the burned row is there at once.
    expect(container.querySelector(".burn-fx")).toBeNull();
    expect(container.querySelector('[data-burned-id="E004"]')).not.toBeNull();
    expect(container.querySelector('[data-evidence-id="E004"]')).toBeNull();
  });

  it("restore all", () => {
    expect(motion).toMatch(/@keyframes change-summary-in\b/);
    expect(css.change).toMatch(/\.change-summary\s*{[^}]*animation:\s*change-summary-in/);
    expect(css.change).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.change-summary\s*{\s*animation:\s*none/);
    vi.useFakeTimers();
    const { container } = incident();
    fireEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    const setTimer = vi.spyOn(window, "setTimeout");
    fireEvent.click(screen.getByRole("button", { name: /^Restore all/ }));
    // No Threads hold timer (THREAD_RESTORE_DELAY_MS) is started, and the card is back at once.
    expect(setTimer.mock.calls.map((c) => c[1])).not.toContain(THREAD_RESTORE_DELAY_MS);
    setTimer.mockRestore();
    expect(container.querySelector('[data-evidence-id="E004"]')).not.toBeNull();
    expect(container.querySelector('[data-burned-id="E004"]')).toBeNull();
  });

  it("answer-card glow with meter transitions", () => {
    expect(css.parchment).toMatch(/\.answer-card\s*{[^}]*transition:\s*box-shadow/);
    expect(css.parchment).toMatch(/\.incident__columns\[data-threads="on"\] \.answer-card\s*{[^}]*box-shadow/);
    expect(css.parchment).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.answer-card\s*{\s*transition:\s*none/);
    expect(css.certainty).toMatch(/\.certainty__segment\s*{[^}]*transition:\s*background/);
    expect(css.certainty).toMatch(/\.certainty__label\s*{[^}]*transition:\s*color/);
    const { container } = incident();
    expect(container.querySelector(".incident__columns")).toHaveAttribute("data-threads", "on");
    cleanup();
    const { rerender } = render(<CertaintyMeter level="hypothesis" />);
    rerender(<CertaintyMeter level="confirmed" />);
    expect(screen.getByTestId("certainty-meter")).toHaveAttribute("data-filled", "3");
  });
});
