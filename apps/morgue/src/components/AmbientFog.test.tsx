import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientFog } from "./AmbientFog.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function reduceMotion(value: boolean) {
  const query = { matches: value, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  window.matchMedia = vi.fn(() => query) as unknown as typeof window.matchMedia;
}

describe("AmbientFog", () => {
  it("renders two aria-hidden layers", () => {
    render(<AmbientFog />);
    expect(screen.getByTestId("ambient-fog")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("ambient-fog-a")).toBeInTheDocument();
    expect(screen.getByTestId("ambient-fog-b")).toBeInTheDocument();
  });

  it("sets data-motion from the reduced-motion preference", () => {
    const { unmount } = render(<AmbientFog />);
    expect(screen.getByTestId("ambient-fog")).toHaveAttribute("data-motion", "on");
    unmount();
    reduceMotion(true);
    render(<AmbientFog />);
    expect(screen.getByTestId("ambient-fog")).toHaveAttribute("data-motion", "off");
  });
});
