import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { bundleByPod, publicLoader } from "../testing/fixtures.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { askButton, renderAsked } from "../testing/renderIncident.js";

/** Validates: Requirements 12.5, 12.6, 12.7, 10.8 */

const bundle = bundleByPod("payments-worker-744897fb67-rqszf");

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  setReducedMotion(true);
});

afterEach(() => {
  cleanup();
  clearMatchMedia();
  window.location.hash = "";
});

const burnButtons = () => screen.getAllByRole("button", { name: /^Burn (?:and ask again, )?evidence E\d+$/ });

/** Presses Tab until focus leaves the document body, returning each focused element. */
async function tabThrough(limit = 300): Promise<HTMLElement[]> {
  const seen: HTMLElement[] = [];
  (document.activeElement as HTMLElement | null)?.blur();
  for (let i = 0; i < limit; i++) {
    await userEvent.tab();
    const el = document.activeElement as HTMLElement;
    if (el === document.body || seen.includes(el)) break;
    seen.push(el);
  }
  return seen;
}

describe("IncidentPage accessibility: tab order (12.6)", () => {
  it("tab order follows DOM order and uses no positive tabindex", async () => {
    await renderAsked(bundle);
    expect(document.querySelectorAll("[tabindex]:not([tabindex='-1']):not([tabindex='0'])")).toHaveLength(0);

    const seen = await tabThrough();
    expect(seen.length).toBeGreaterThan(10);
    for (let i = 1; i < seen.length; i++) {
      // DOCUMENT_POSITION_FOLLOWING (4): the next stop comes after the previous one.
      expect(seen[i - 1]!.compareDocumentPosition(seen[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("visits the regions in visual order: header, timeline, dial, answer, evidence", async () => {
    await renderAsked(bundle);
    const seen = await tabThrough();
    const region = (el: HTMLElement): number => {
      if (el.closest(".incident-bar")) return 0;
      if (el.closest("[aria-label='Timeline']") || el.closest(".timeline")) return 1;
      if (el.closest(".dial-col")) return 2;
      if (el.closest(".answer-col")) return 3;
      if (el.closest(".evidence-board")) return 4;
      return -1;
    };
    const regions = seen.map(region);
    expect(regions).not.toContain(-1);
    expect(regions).toEqual([...regions].sort((a, b) => a - b));
    expect(new Set(regions)).toEqual(new Set([0, 1, 2, 3, 4]));
  });
});

describe("IncidentPage accessibility: names and landmarks (12.5)", () => {
  it("gives every button, link, radio and text input an accessible name", async () => {
    await renderAsked(bundle);
    const controls = [
      ...screen.getAllByRole("button"),
      ...screen.getAllByRole("link"),
      ...screen.getAllByRole("radio"),
      ...screen.getAllByRole("textbox"),
    ];
    expect(controls.length).toBeGreaterThan(10);
    for (const el of controls) expect(el).toHaveAccessibleName();
  });

  it("names the main controls", async () => {
    await renderAsked(bundle);
    expect(askButton()).toHaveAccessibleName("Summon the answer");
    expect(screen.getByRole("button", { name: /^Restore all/ })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Timeline" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Evidence board" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Spirit dial" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /spirits answer/i })).toBeInTheDocument();
    expect(burnButtons().length).toBeGreaterThan(0);
  });

  it("has exactly one h1 on the page", async () => {
    await renderAsked(bundle);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("has exactly one h1 and one main in the full app", async () => {
    window.location.hash = `#/incident/${bundle.bundleId}`;
    render(<App loader={publicLoader([bundle])} />);
    await screen.findByRole("button", { name: "Summon the answer" });
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(within(screen.getByRole("main")).getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

describe("IncidentPage accessibility: focus after a Burn (12.7, 10.8)", () => {
  it("moves focus to the ribbon heading after a Burn", async () => {
    await renderAsked(bundle);
    await userEvent.click(burnButtons()[0]!);
    const heading = await screen.findByRole("heading", { name: "What changed" });
    await waitFor(() => expect(heading).toHaveFocus());
  });
});

describe("IncidentPage accessibility: state is also text (12.5)", () => {
  it("shows cited, level and verdict as text, with no reliance on colour", async () => {
    await renderAsked(bundle);

    const levels = Array.from(document.querySelectorAll(".level-badge__text")).map((n) => n.textContent);
    expect(levels.length).toBeGreaterThan(0);
    for (const l of levels) expect(["confirmed", "probable", "hypothesis"]).toContain(l);

    const badges = Array.from(document.querySelectorAll(".evidence-card-badge")).map((n) => n.textContent ?? "");
    expect(badges.length).toBeGreaterThan(0);
    for (const b of badges) expect(b).toMatch(/^cited/);

    const tile = screen.getByTestId("verdict-tile");
    expect(tile).toHaveTextContent("Rules verdict");
    expect(tile.querySelector(".verdict-tile__word")?.textContent).toBeTruthy();
    expect(screen.getByTestId("ouija-text").textContent).toBeTruthy();
  });

  it("shows burned as text in the Gone section and in the ribbon", async () => {
    await renderAsked(bundle);
    const label = burnButtons()[0]!.getAttribute("aria-label")!;
    const id = /(E\d+)$/.exec(label)![1]!;
    await userEvent.click(burnButtons()[0]!);

    await screen.findByTestId("change-summary");
    expect(screen.getByText(`${id} burned`, { selector: ".change-summary__tag" })).toBeInTheDocument();
    const gone = document.querySelector(`.gone [data-burned-id="${id}"]`);
    expect(gone).not.toBeNull();
    expect(gone?.textContent).toMatch(/burned/i);
  });

  it("shows 'Rules only' as text in the answer heading when the answer is classifier-built", async () => {
    await renderAsked(bundle);
    expect(screen.getByRole("heading", { level: 2, name: /spirits answer/i })).not.toHaveTextContent(/rules only/i);

    await userEvent.click(burnButtons()[0]!);
    await screen.findByTestId("change-summary");
    await userEvent.click(burnButtons()[0]!);

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: /spirits answer/i })).toHaveTextContent(/rules only/i),
    );
  });
});
