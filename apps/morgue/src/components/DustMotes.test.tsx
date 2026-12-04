import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DustMotes } from "./DustMotes.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function reduceMotion(value: boolean) {
  const query = { matches: value, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  window.matchMedia = vi.fn(() => query) as unknown as typeof window.matchMedia;
}

describe("DustMotes", () => {
  it("is aria-hidden and renders 14 motes", () => {
    render(<DustMotes />);
    expect(screen.getByTestId("dust-motes")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByTestId("dust-mote")).toHaveLength(14);
  });

  it("makes every fifth mote mint and staggers delays", () => {
    render(<DustMotes />);
    const motes = screen.getAllByTestId("dust-mote");
    motes.forEach((m, i) => {
      expect(m.classList.contains("dust-mote--mint")).toBe((i + 1) % 5 === 0);
    });
    expect(motes.filter((m) => m.classList.contains("dust-mote--mint"))).toHaveLength(2);
    expect(new Set(motes.map((m) => m.style.animationDelay)).size).toBe(14);
  });

  it("sets data-motion from the reduced-motion preference", () => {
    const { unmount } = render(<DustMotes />);
    expect(screen.getByTestId("dust-motes")).toHaveAttribute("data-motion", "on");
    unmount();
    reduceMotion(true);
    render(<DustMotes />);
    expect(screen.getByTestId("dust-motes")).toHaveAttribute("data-motion", "off");
  });
});
