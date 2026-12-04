import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { DIAL_CENTER, OuijaBoard, SILENT_TEXT } from "./OuijaBoard.js";

beforeEach(() => clearMatchMedia());
afterEach(cleanup);

describe("Dial structure (Req 7.3 to 7.8)", () => {
  it("is a labelled image whose ring and disc are decorative", () => {
    render(<OuijaBoard verdictWord={null} askCount={0} />);
    expect(screen.getByRole("img", { name: /spirit dial/i })).toBe(screen.getByTestId("ouija-svg"));
    expect(screen.getByTestId("dial-ring")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector(".dial__disc")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector(".dial__inner")).toHaveAttribute("aria-hidden", "true");
  });

  it("is 340px wide with the lens resting near the bottom edge before the first ask", () => {
    render(<OuijaBoard verdictWord={null} askCount={0} />);
    expect(document.querySelector<HTMLElement>(".dial")?.style.width).toBe("340px");
    expect(screen.getByTestId("ouija-svg")).toHaveAttribute("viewBox", "0 0 340 340");
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "");
    expect(DIAL_CENTER).toEqual({ x: 170, y: 170 });
  });

  it("shows a caption that follows the state, and the status as the big word", async () => {
    render(<OuijaBoard verdictWord="OOM" askCount={0} />);
    expect(screen.getByText("THE SPIRITS WAIT")).toBeInTheDocument();
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "idle");
  });

  it("shows 'THE SPIRITS SAY', the word and no summary until the spelling is done", async () => {
    render(<OuijaBoard verdictWord="OOM" askCount={1} summary="probable, by E009 and E006" />);
    expect(screen.getByText("THE SPIRITS SPELL")).toBeInTheDocument();
    expect(screen.queryByTestId("ouija-summary")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "done"), { timeout: 3000 });
    expect(screen.getByText("THE SPIRITS SAY")).toBeInTheDocument();
    expect(screen.getByTestId("ouija-text")).toHaveTextContent("OOM");
    expect(screen.getByTestId("ouija-summary")).toHaveTextContent("probable, by E009 and E006");
  });

  it("keeps the summary out of the live region, so only the word is announced", async () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} summary="probable, by E009" />);
    expect(screen.getByTestId("ouija-live")).toHaveTextContent(/^OOM$/);
    expect(screen.getByTestId("ouija-live")).not.toContainElement(screen.getByTestId("ouija-summary"));
  });

  it("lights the letters of the word in teal after the spelling, and only then", async () => {
    render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(document.querySelectorAll(".dial__char--lit")).toHaveLength(0);
    await waitFor(() => expect(document.querySelectorAll(".dial__char--lit")).toHaveLength(2), { timeout: 3000 });
    const lit = [...document.querySelectorAll(".dial__char--lit")].map((n) => n.getAttribute("data-letter"));
    expect(lit.sort()).toEqual(["M", "O"]);
  });

  it("shows the silent text as the word and no summary for a silent answer", async () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="OOM" askCount={1} silent summary="should not matter" />);
    expect(screen.getByTestId("ouija-text")).toHaveTextContent(SILENT_TEXT);
    expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-long", "true");
  });

  it("is static under reduced motion: data-motion off, lens jumps to the last letter", () => {
    setReducedMotion(true);
    render(<OuijaBoard verdictWord="PROBE" askCount={1} />);
    const root = document.querySelector(".ouija");
    expect(root).toHaveAttribute("data-motion", "off");
    expect(screen.getByTestId("planchette")).toHaveAttribute("data-at", "E");
    expect(screen.getByTestId("ouija-text")).toHaveTextContent("PROBE");
  });

  it("animates by default", () => {
    render(<OuijaBoard verdictWord="OOM" askCount={0} />);
    expect(document.querySelector(".ouija")).toHaveAttribute("data-motion", "on");
  });

  it("floats the lens only while it is not spelling", async () => {
    render(<OuijaBoard verdictWord="OOM" askCount={1} />);
    expect(document.querySelector(".dial__lens-float")).toHaveClass("dial__lens-float--still");
    await waitFor(() => expect(document.querySelector(".dial__lens-float")).not.toHaveClass("dial__lens-float--still"), {
      timeout: 3000,
    });
  });
});
