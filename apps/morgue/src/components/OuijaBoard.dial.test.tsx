import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dialFontSize } from "../domain/dialFont.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { GOOD_BYE_POINT, OuijaBoard, PLANCHETTE_REST, SILENT_TEXT, wordSizeCqi } from "./OuijaBoard.js";

beforeEach(() => clearMatchMedia());
afterEach(cleanup);

const size = () => Number(screen.getByTestId("ouija-text").style.getPropertyValue("--word-size"));

describe("Board structure (Req 9.3)", () => {
  it("is a labelled image drawn at 520 x 380 with the planchette parked before the first ask", () => {
    render(<OuijaBoard verdictWord={null} askCount={0} />);
    expect(screen.getByRole("img", { name: /spirit board/i })).toBe(screen.getByTestId("ouija-svg"));
    expect(screen.getByTestId("ouija-svg")).toHaveAttribute("viewBox", "0 0 520 380");
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "");
    expect(PLANCHETTE_REST).toEqual({ x: 470, y: 300 });
  });

  it("marks every decorative layer aria-hidden", () => {
    render(<OuijaBoard verdictWord={null} askCount={0} />);
    expect(screen.getByTestId("board-wood")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("planchette")).toHaveAttribute("aria-hidden", "true");
    for (const sel of [".board__glyphs", ".board__words", ".board__letters"]) {
      expect(document.querySelector(sel)).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("draws sun and moon glyphs, the digits 1 to 0 and GOOD BYE", () => {
    render(<OuijaBoard verdictWord={null} askCount={0} />);
    expect(document.querySelectorAll(".board__glyph")).toHaveLength(2);
    expect([...document.querySelectorAll("[data-digit]")].map((n) => n.textContent).join("")).toBe("1234567890");
    expect(document.querySelector('[data-word="GOOD BYE"]')).toHaveTextContent("GOOD BYE");
  });

  it("arches the alphabet in two rows, A to M above N to Z", () => {
    render(<OuijaBoard verdictWord={null} askCount={0} />);
    const y = (ch: string) => Number(document.querySelector(`[data-letter="${ch}"]`)?.getAttribute("y"));
    expect(y("M")).toBeLessThan(y("N"));
    expect(y("A")).toBeGreaterThan(y("G"));
    expect(y("N")).toBeGreaterThan(y("T"));
  });
});

describe("Board states (Req 9.4 to 9.6)", () => {
  it("waiting: shows the instruction, no letters lit, no summary", () => {
    render(<OuijaBoard verdictWord="OOM" askCount={0} />);
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "idle");
    expect(screen.getByTestId("ouija-board")).toHaveAttribute("data-state", "idle");
    expect(document.querySelectorAll(".dial__char--lit")).toHaveLength(0);
  });

  it("spelling: hides the summary until the word is spelled, then shows it", async () => {
    render(<OuijaBoard verdictWord="ROLLOUT" askCount={1} summary="probable, by E009" />);
    expect(screen.getByTestId("ouija-board")).toHaveAttribute("data-state", "spelling");
    expect(screen.queryByTestId("ouija-summary")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("ouija-board")).toHaveAttribute("data-state", "done"), { timeout: 9000 });
    expect(screen.getByTestId("ouija-text")).toHaveTextContent("ROLLOUT");
    expect(screen.getByTestId("ouija-summary")).toHaveTextContent("probable, by E009");
  }, 15000);

  it("answered: lights the letters of the word", () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    const lit = [...document.querySelectorAll(".dial__char--lit")].map((n) => n.getAttribute("data-letter"));
    expect(lit.sort()).toEqual(["M", "O"]);
    expect(document.querySelector(".board__goodbye--lit")).toBeNull();
  });

  it("silent: lights GOOD BYE, rests the planchette there and shows no word or summary", () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} silent summary="should not matter" />);
    expect(screen.getByTestId("ouija-text")).toHaveTextContent(SILENT_TEXT);
    expect(screen.getByTestId("ouija-board")).toHaveAttribute("data-state", "silent");
    expect(document.querySelector(".board__goodbye--lit")).not.toBeNull();
    expect(document.querySelectorAll(".dial__char--lit")).toHaveLength(0);
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "GOODBYE");
    expect(screen.queryByTestId("ouija-summary")).toBeNull();
    expect(screen.queryByText("SILENT")).toBeNull();
    expect(GOOD_BYE_POINT).toEqual({ x: 260, y: 348 });
  });
});

describe("Board verdict size (Req 9.7)", () => {
  it("scales ROLLOUT, DELETED and UNKNOWN below the size of a short word, using dialFontSize", () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    const short = size();
    for (const word of ["ROLLOUT", "DELETED", "UNKNOWN"]) {
      expect(wordSizeCqi(word)).toBeLessThan(short);
      expect(wordSizeCqi(word)).toBeGreaterThan(0);
    }
    expect(dialFontSize("ROLLOUT")).toBeLessThan(dialFontSize("OOM"));
    cleanup();
    render(<OuijaBoard verdictWord="ROLLOUT" askCount={1} />);
    expect(size()).toBe(wordSizeCqi("ROLLOUT"));
  });
});

describe("Board verdict fit (Req 18.3)", () => {
  it("keeps ROLLOUT, DELETED and UNKNOWN within 40% of the board width on one line", () => {
    const GLYPH_EM = 0.78;
    for (const word of ["ROLLOUT", "DELETED", "UNKNOWN"]) {
      setReducedMotion(true);
      render(<OuijaBoard verdictWord={word} askCount={1} />);
      expect(screen.getByTestId("ouija-text")).toHaveTextContent(word);
      expect(size()).toBe(wordSizeCqi(word));
      expect(size() * word.length * GLYPH_EM).toBeLessThanOrEqual(40);
      cleanup();
    }
  });
});

describe("Board motion", () => {
  it("is static under reduced motion: data-motion off, planchette on the last letter", () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="PROBE" askCount={1} />);
    expect(document.querySelector(".ouija")).toHaveAttribute("data-motion", "off");
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "E");
    expect(screen.getByTestId("ouija-text")).toHaveTextContent("PROBE");
  });

  it("animates by default", () => {
    render(<OuijaBoard verdictWord="OOM" askCount={0} />);
    expect(document.querySelector(".ouija")).toHaveAttribute("data-motion", "on");
  });

  it("reports spelling to the page, true while spelling and false after", async () => {
    const calls: boolean[] = [];
    render(<OuijaBoard verdictWord="OOM" askCount={1} onSpellingChange={(s) => calls.push(s)} />);
    expect(calls[0]).toBe(true);
    await waitFor(() => expect(calls[calls.length - 1]).toBe(false), { timeout: 6000 });
  }, 10000);
});
