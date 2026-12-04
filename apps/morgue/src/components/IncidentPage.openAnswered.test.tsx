import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bundleByPod } from "../testing/fixtures.js";
import { clearMatchMedia } from "../testing/motion.js";
import { renderIncident } from "../testing/renderIncident.js";

// dd7bede6 is the payments-worker fixture.
const GRIMSTONE = () => bundleByPod("payments-worker-744897fb67-rqszf");

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});
afterEach(cleanup);

describe("open answered", () => {
  it("shows the answer and the cited evidence on load, with no click", async () => {
    renderIncident(GRIMSTONE());
    const region = await screen.findByRole("region", { name: /spirits answer/i });
    expect(region.textContent ?? "").not.toBe("");
    expect(within(region).getAllByRole("listitem").length).toBeGreaterThan(0);
    const cited = within(screen.getByRole("group", { name: "Filter" })).getByRole("button", { name: /^Cited/ });
    const count = Number(cited.querySelector(".filter-control__count")?.textContent);
    expect(count).toBeGreaterThan(0);
  });
});
