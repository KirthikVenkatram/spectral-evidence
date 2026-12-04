import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { Aurora } from "../components/Aurora.js";
import { CertaintyMeter } from "../components/CertaintyMeter.js";
import { EvidenceBoard } from "../components/EvidenceBoard.js";
import { OuijaBoard } from "../components/OuijaBoard.js";
import { ThreadOverlay } from "../components/ThreadOverlay.js";
import type { DataLoader } from "../data/loader.js";
import { citedIdSet } from "../domain/claimSource.js";
import { bundleByPod, capturedBundles, publicAnswer, publicAnswerIndex } from "../testing/fixtures.js";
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
  parchment: read("../components/Parchment.css"),
};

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
    ["live dot", css.header, /\.live-pill__dot\s*{[^}]*animation:\s*lit/],
    ["cited-card pulse", css.board, /\.evidence-card\[data-cited="true"\]\s*{[^}]*animation:\s*pulse/],
    ["home rise", css.home, /\.rise\s*{[^}]*animation:\s*rise/],
    ["preview ring", css.home, /\.preview__ring\s*{[^}]*animation:\s*spin/],
    ["hover lift", css.home, /\.drawer\s*{[^}]*transition:[^;]*transform/],
    ["certainty meter fill", css.parchment, /transition:\s*background-color/],
    ["dial ring", css.ouija, /animation:\s*spin/],
    ["lit letters", css.ouija, /animation:\s*lit/],
    ["lens float", css.ouija, /animation:\s*float/],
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

  it("the data-motion=off rules cover the aurora, dial, home rise, preview ring and hover lift", () => {
    expect(css.aurora).toMatch(/\.aurora-root\[data-motion="off"\] \.aurora\s*{[^}]*animation:\s*none/);
    for (const sel of ["dial__ring", "dial__char--lit", "dial__lens-float"]) {
      expect(css.ouija).toContain(`.ouija[data-motion="off"] .${sel}`);
    }
    expect(css.home).toMatch(/\.home\[data-motion="off"\] \.rise,\s*\.home\[data-motion="off"\] \.preview__ring\s*{[^}]*animation:\s*none/);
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
    expect(screen.getByTestId("dial-ring")).toBeInTheDocument();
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

  describe("Home screen (11.10): rise, hover lift and preview ring", () => {
    const loader: DataLoader = {
      loadBundles: async () => ({ bundles: capturedBundles(), rejected: [] }),
      loadAnswerIndex: async () => ({ ok: true, value: [] }),
      loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
    };

    it("marks the home root off and still renders the cases, the preview ring and the hero at once", async () => {
      const { container } = render(<App loader={loader} />);
      await screen.findByText("Open a drawer to question the spirits");
      expect(container.querySelector(".home")).toHaveAttribute("data-motion", "off");
      expect(screen.queryByTestId("aurora")).toBeNull();
      expect(container.querySelectorAll(".drawer").length).toBe(capturedBundles().length);
      expect(container.querySelector(".preview__ring")).not.toBeNull();
      expect(container.querySelector(".rise")).not.toBeNull();
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });
  });
});
