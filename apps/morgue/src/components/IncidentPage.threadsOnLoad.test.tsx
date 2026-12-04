import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bundleByPod } from "../testing/fixtures.js";
import { setReducedMotion } from "../testing/motion.js";
import { renderIncident } from "../testing/renderIncident.js";
import { THREAD_LOAD_DELAY_MS } from "./IncidentPage.js";

// dd7bede6 is the payments-worker fixture.
const GRIMSTONE = () => bundleByPod("payments-worker-744897fb67-rqszf");

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  setReducedMotion(false);
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom has no layout. Give the claim, cards and wrapper distinct boxes so threads can be routed.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.hasAttribute("data-claim-id")) return rect(400, 100, 300, 80);
    if (this.hasAttribute("data-evidence-id")) return rect(0, 300, 300, 80);
    return rect(0, 0, 1000, 1000);
  });
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Threads on load", () => {
  it("draws at least one thread once the load spelling ends, with no click", async () => {
    renderIncident(GRIMSTONE());
    await screen.findByRole("region", { name: /spirits answer/i });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(THREAD_LOAD_DELAY_MS + 500);
    });
    const overlay = screen.getByTestId("thread-overlay");
    expect(overlay.querySelectorAll("path").length).toBeGreaterThanOrEqual(1);
  });
});
