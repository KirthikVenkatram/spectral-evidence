import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { BURN_STAGE_MS, BurnFx, type BurnStage } from "./BurnFx.js";

afterEach(() => {
  cleanup();
  clearMatchMedia();
});

const root = (c: HTMLElement) => c.querySelector(".burn-fx") as HTMLElement;

describe("BurnFx", () => {
  it("uses the Burn_Sequence timeline", () => {
    expect([...BURN_STAGE_MS]).toEqual([0, 380, 760, 1100]);
  });

  it("is decorative: aria-hidden, no text, data-motion on", () => {
    const { container } = render(<BurnFx stage={0} kind="card" />);
    expect(root(container)).toHaveAttribute("aria-hidden", "true");
    expect(root(container)).toHaveAttribute("data-motion", "on");
    expect(container.textContent).toBe("");
  });

  it.each([0, 1, 2, 3] as BurnStage[])("reflects stage %i and kind", (stage) => {
    const { container } = render(<BurnFx stage={stage} kind="row" />);
    expect(root(container)).toHaveAttribute("data-stage", String(stage));
    expect(root(container)).toHaveAttribute("data-kind", "row");
  });

  it("shows sparks for a card in stage 0 and none once collapsing", () => {
    const { container, rerender } = render(<BurnFx stage={0} kind="card" />);
    expect(container.querySelectorAll(".burn-fx__spark").length).toBeGreaterThan(0);
    rerender(<BurnFx stage={2} kind="card" />);
    expect(container.querySelectorAll(".burn-fx__spark")).toHaveLength(0);
  });

  it("is off and hidden under reduced motion", () => {
    setReducedMotion(true);
    const { container } = render(<BurnFx stage={0} kind="card" />);
    expect(root(container)).toHaveAttribute("data-motion", "off");
    expect(root(container).style.display).toBe("none");
  });
});
