import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INSTRUCTION_TEXT, OuijaBoard, SILENT_TEXT } from "./OuijaBoard.js";

function mockReducedMotion(reduce: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const text = () => screen.getByTestId("ouija-text").textContent;
const live = () => screen.getByTestId("ouija-live").textContent;
const at = () => screen.getByTestId("planchette").getAttribute("data-at");

beforeEach(() => mockReducedMotion(false));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("OuijaBoard board (Req 9.3)", () => {
  it("draws the 26 letters, YES, NO, digits and GOOD BYE in SVG", () => {
    const { container } = render(<OuijaBoard verdictWord={null} askCount={0} />);
    const svg = screen.getByTestId("ouija-svg");
    expect(svg.tagName.toLowerCase()).toBe("svg");
    const letters = [...container.querySelectorAll("[data-letter]")].map((n) => n.textContent);
    expect(letters.join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    const words = [...container.querySelectorAll("[data-word]")].map((n) => n.textContent);
    expect(words.sort()).toEqual(["GOOD BYE", "NO", "YES"]);
    expect(svg.textContent).toMatch(/1234567890/);
  });

  it("shows the word, then the summary, and keeps the summary out of the live region (9.5)", () => {
    mockReducedMotion(true);
    const { container } = render(<OuijaBoard verdictWord="OOM" askCount={1} summary="probable, by E001" />);
    const centre = container.querySelector(".board__centre") as HTMLElement;
    expect([...centre.children].map((n) => n.textContent)).toEqual(["OOM", "probable, by E001"]);
    expect(screen.getByTestId("ouija-live")).not.toContainElement(screen.getByTestId("ouija-summary"));
    expect(live()).toBe("OOM");
    const lit = [...container.querySelectorAll(".dial__char--lit")].map((n) => n.textContent).sort();
    expect(lit).toEqual(["M", "O"]);
  });

  it("shows the instruction before the first ask", () => {
    render(<OuijaBoard verdictWord="OOM" askCount={0} />);
    expect(text()).toBe("Pick a question, then press Summon the answer");
    expect(text()).toBe(INSTRUCTION_TEXT);
    expect(live()).toBe("");
  });
});

describe("OuijaBoard Reduced_Motion", () => {
  it("shows the verdict word at once and rests the planchette on the last letter", () => {
    mockReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(text()).toBe("OOM");
    expect(at()).toBe("M");
  });

  it("does the same for a silent answer, resting on GOOD BYE", () => {
    mockReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} silent />);
    expect(text()).toBe(SILENT_TEXT);
    expect(at()).toBe("GOODBYE");
  });
});

describe("OuijaBoard silent (Req 9.6)", () => {
  it("moves to GOOD BYE and shows THE SPIRITS ARE SILENT", async () => {
    render(<OuijaBoard verdictWord="OOM" askCount={1} silent />);
    await waitFor(() => expect(text()).toBe("THE SPIRITS ARE SILENT"), { timeout: 3000 });
    expect(at()).toBe("GOODBYE");
    expect(live()).toBe("THE SPIRITS ARE SILENT");
  });
});

describe("OuijaBoard animated spelling", () => {
  it("shows the letters spelled so far, then the word within 2 seconds", async () => {
    render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "spelling");
    await waitFor(() => expect(text()).toBe("OOM"), { timeout: 2500 });
    expect(at()).toBe("M");
  });
});

describe("OuijaBoard aria-live (Req 9.11)", () => {
  it("announces once per ask, including the same word with a higher askCount", () => {
    mockReducedMotion(true);
    const { rerender } = render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(live()).toBe("OOM");
    const region = screen.getByTestId("ouija-live");
    expect(region.getAttribute("aria-live")).toBe("polite");
    const first = region.firstElementChild;

    // Re-rendering with unchanged props does not announce again.
    rerender(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(region.firstElementChild).toBe(first);

    // Same word, higher askCount: a fresh announcement node.
    rerender(<OuijaBoard verdictWord="OOM" askCount={2} />);
    expect(live()).toBe("OOM");
    expect(region.firstElementChild).not.toBe(first);
    expect(region.children).toHaveLength(1);
  });

  it("announces the whole word once while spelling, never letter by letter", async () => {
    render(<OuijaBoard verdictWord="PROBE" askCount={1} />);
    const region = screen.getByTestId("ouija-live");
    const seen = new Set<string>();
    const observer = new MutationObserver(() => seen.add(region.textContent ?? ""));
    observer.observe(region, { childList: true, subtree: true, characterData: true });
    expect(live()).toBe("PROBE");
    await waitFor(() => expect(text()).toBe("PROBE"), { timeout: 3000 });
    observer.disconnect();
    expect([...seen].filter((s) => s !== "PROBE")).toEqual([]);
  });
});

describe("OuijaBoard restart", () => {
  it("completes the running spelling and starts the new one", async () => {
    const { rerender } = render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "spelling");
    expect(live()).toBe("OOM");

    rerender(<OuijaBoard verdictWord="PROBE" askCount={2} />);
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "spelling");
    expect(live()).toBe("PROBE");

    await waitFor(() => expect(text()).toBe("PROBE"), { timeout: 3000 });
    expect(at()).toBe("E");
    expect(live()).toBe("PROBE");
  });

  it("restarting with the same word still respells and ends on it", async () => {
    const { rerender } = render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    rerender(<OuijaBoard verdictWord="OOM" askCount={2} />);
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "spelling");
    await waitFor(() => expect(text()).toBe("OOM"), { timeout: 3000 });
    expect(at()).toBe("M");
  });
});
