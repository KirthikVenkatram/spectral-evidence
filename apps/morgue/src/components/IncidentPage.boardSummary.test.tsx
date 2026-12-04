import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { burnName } from "../testing/burn.js";
import { bundleByPod } from "../testing/fixtures.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { renderIncident } from "../testing/renderIncident.js";

// dd7bede6 is the payments-worker fixture. Runs over the real files in public/data.
const GRIMSTONE = () => bundleByPod("payments-worker-744897fb67-rqszf");

const word = () => screen.getByTestId("ouija-text");
const summary = () => screen.getByTestId("ouija-summary");
const tileLine = () => screen.getByTestId("verdict-tile").querySelector(".verdict-tile__line")?.textContent;

beforeEach(() => {
  // Reduced motion: the board spells at once, so no animation timing is needed.
  setReducedMotion(true);
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  clearMatchMedia();
});

describe("board summary matches the VerdictTile", () => {
  it("dd7bede6 reads 'confirmed · E001' under OOM on load, then 'probable · E009' under ROLLOUT after burning E001", async () => {
    renderIncident(GRIMSTONE());
    await screen.findByRole("region", { name: /spirits answer/i });
    await waitFor(() => expect(word()).toHaveTextContent("OOM"));
    expect(summary().textContent?.trim()).toBe("confirmed · E001");
    expect(tileLine()).toBe("confirmed · E001");

    await userEvent.click(screen.getByRole("button", { name: burnName("E001") }));
    await waitFor(() => expect(word()).toHaveTextContent("ROLLOUT"), { timeout: 4000 });
    await waitFor(() => expect(summary().textContent?.trim()).toBe("probable · E009"));
    expect(tileLine()).toBe("probable · E009");
  });
});
