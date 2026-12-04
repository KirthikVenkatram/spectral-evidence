import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import type { ClaimLevel } from "@spectral/schema";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { CertaintyMeter, filledSegments } from "./CertaintyMeter.js";

afterEach(cleanup);

const LEVELS: readonly ClaimLevel[] = ["hypothesis", "probable", "confirmed"];

describe("CertaintyMeter", () => {
  it.each([
    ["hypothesis", 1],
    ["probable", 2],
    ["confirmed", 3],
  ] as const)("fills %s with %i segment(s)", (level, count) => {
    const { container } = render(<CertaintyMeter level={level} />);
    expect(filledSegments(level)).toBe(count);
    expect(container.querySelectorAll(".certainty__segment")).toHaveLength(3);
    expect(container.querySelectorAll(".certainty__segment--on")).toHaveLength(count);
    expect(screen.getByRole("img", { name: `Certainty: ${level}` })).toBeTruthy();
  });

  it("shows all three level names and marks only the current one", () => {
    const { container } = render(<CertaintyMeter level="probable" />);
    const labels = Array.from(container.querySelectorAll(".certainty__label")).map((n) => n.textContent);
    expect(labels).toEqual(["hypothesis", "probable", "confirmed"]);
    const current = container.querySelectorAll(".certainty__label--current");
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe("probable");
  });

  it("tags each segment with its level and styles with the 300ms Séance rules", () => {
    const { container } = render(<CertaintyMeter level="hypothesis" />);
    const segs = Array.from(container.querySelectorAll(".certainty__segment"));
    expect(segs.map((s) => LEVELS.find((l) => s.classList.contains(`certainty__segment--${l}`)))).toEqual(LEVELS);
    const css = readFileSync(resolve(process.cwd(), "src/components/CertaintyMeter.css"), "utf8");
    expect(css).toContain("transition: background 300ms ease");
    expect(css).toContain("repeating-linear-gradient");
    expect(css).not.toMatch(/--(teal|violet|rose|text-2|text|glass)\b/);
  });

  // Feature: morgue-ui-redesign, Property 6: Certainty meter reflects the level
  // **Validates: Requirements 8.2, 8.3, 14.5**
  it("fills levelIndex+1 segments and names the level, for any level", () => {
    fc.assert(
      fc.property(fc.constantFrom(...LEVELS), (level) => {
        cleanup();
        const { container } = render(<CertaintyMeter level={level} />);
        const meter = screen.getByTestId("certainty-meter");
        const expected = LEVELS.indexOf(level) + 1;
        expect(container.querySelectorAll(".certainty__segment--on")).toHaveLength(expected);
        expect(meter.getAttribute("data-filled")).toBe(String(expected));
        expect(meter.getAttribute("aria-label")).toBe(`Certainty: ${level}`);
        expect(meter.className).toContain(`certainty--${level}`);
      }),
    );
  });
});
