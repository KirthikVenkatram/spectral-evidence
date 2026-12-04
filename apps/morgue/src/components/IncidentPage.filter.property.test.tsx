import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { burnName } from "../testing/burn.js";
import { bundleByPod } from "../testing/fixtures.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { renderAsked } from "../testing/renderIncident.js";

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  setReducedMotion(true);
});

afterEach(() => {
  cleanup();
  clearMatchMedia();
});

const bundle = bundleByPod("payments-worker-744897fb67-rqszf");

/** Everything the Evidence Challenge owns: burned set, selected claim, verdict and answer. */
function challengeState() {
  return {
    restore: screen.getByRole("button", { name: /^Restore all/ }).textContent,
    verdict: screen.getByTestId("ouija-text").textContent,
    tile: screen.getByTestId("verdict-tile").textContent,
    pressed: Array.from(document.querySelectorAll<HTMLElement>("[data-claim-id] > button[aria-pressed]")).map((b) =>
      b.getAttribute("aria-pressed"),
    ),
    answer: screen.getByRole("region", { name: /spirits answer/i }).textContent,
  };
}

const goneIds = () => Array.from(document.querySelectorAll("[data-burned-id]")).map((n) => n.getAttribute("data-burned-id"));

const FILTERS = ["All", "Cited", "Missing"] as const;

describe("Filter control", () => {
  // Feature: morgue-ui-redesign, Property 7: Filters never change challenge state
  // **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
  it("never changes the burned set, the selected claim or the displayed answer", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom(...FILTERS), { minLength: 1, maxLength: 6 }), async (choices) => {
        cleanup();
        await renderAsked(bundle);
        await userEvent.click(screen.getByRole("button", { name: burnName("E002") }));
        const claimButton = document.querySelector<HTMLElement>("[data-claim-id] > button[aria-pressed]");
        if (claimButton) await userEvent.click(claimButton);
        const before = challengeState();
        const goneBefore = goneIds();
        expect(goneBefore).toEqual(["E002"]);
        for (const name of choices) {
          await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
          expect(challengeState()).toEqual(before);
        }
        // The Gone list is hidden by the Cited filter, and is back, unchanged, under All.
        await userEvent.click(screen.getByRole("button", { name: /^All/ }));
        expect(goneIds()).toEqual(goneBefore);
        expect(challengeState()).toEqual(before);
      }),
      { numRuns: 12 },
    );
  }, 60_000);

  it("is a no-op example: switching to Missing and back keeps the answer", async () => {
    await renderAsked(bundle);
    const before = challengeState();
    await userEvent.click(screen.getByRole("button", { name: /^Missing/ }));
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(challengeState()).toEqual(before);
  });
});
