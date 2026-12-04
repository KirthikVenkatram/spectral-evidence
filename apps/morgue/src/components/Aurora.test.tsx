import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import type { DataLoader } from "../data/loader.js";
import { Aurora } from "./Aurora.js";

const loader: DataLoader = {
  loadBundles: async () => ({ bundles: [], rejected: [] }),
  loadAnswerIndex: async () => ({ ok: true, value: [] }),
  loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
};

afterEach(() => {
  cleanup();
  window.location.hash = "";
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function reduceMotion(value: boolean) {
  const query = { matches: value, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  window.matchMedia = vi.fn(() => query) as unknown as typeof window.matchMedia;
}

describe("Aurora", () => {
  it("renders two decorative layers hidden from assistive technology", () => {
    render(<Aurora variant="incident" />);
    const root = screen.getByTestId("aurora");
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("aurora-a")).toBeInTheDocument();
    expect(screen.getByTestId("aurora-b")).toBeInTheDocument();
    expect(root.querySelectorAll("a, button, input, [tabindex]").length).toBe(0);
    expect(root.textContent).toBe("");
  });

  it("is not focusable: no tabindex on the root or the layers", () => {
    render(<Aurora variant="home" />);
    for (const id of ["aurora", "aurora-a", "aurora-b"]) {
      const el = screen.getByTestId(id);
      expect(el).not.toHaveAttribute("tabindex");
      expect(el.tabIndex).toBe(-1);
    }
  });

  it.each(["home", "incident"] as const)("marks the %s variant", (variant) => {
    render(<Aurora variant={variant} />);
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-variant", variant);
  });

  it("is animated by default and static under reduced motion", () => {
    const { unmount } = render(<Aurora variant="home" />);
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-motion", "on");
    unmount();
    reduceMotion(true);
    render(<Aurora variant="home" />);
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-motion", "off");
  });

  it("follows the route when rendered from App: home, then incident", async () => {
    render(<App loader={loader} />);
    await screen.findByText(/only what the pod left behind/i);
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-variant", "home");
    act(() => {
      window.location.hash = "#/incident/nope";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByRole("heading", { name: "No such incident" });
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-variant", "incident");
  });

  it("is static under reduced motion when rendered from App", async () => {
    reduceMotion(true);
    render(<App loader={loader} />);
    await screen.findByText(/only what the pod left behind/i);
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-motion", "off");
  });
});
