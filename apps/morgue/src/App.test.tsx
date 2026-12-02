import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";
import type { DataLoader } from "./data/loader.js";

function loaderWith(overrides: Partial<DataLoader> = {}): DataLoader {
  return {
    loadBundles: async () => ({ bundles: [], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: [] }),
    loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("App data loading and routing", () => {
  it("shows loading text, then the home screen", async () => {
    render(<App loader={loaderWith()} />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    expect(await screen.findByText(/only what the pod left behind/i)).toBeInTheDocument();
  });

  it("names a rejected bundle in a visible notice", async () => {
    const loader = loaderWith({
      loadBundles: async () => ({
        bundles: [],
        rejected: [{ file: "data/bundles/bad.json", issues: ["manifest mismatch"], kind: "validation" }],
      }),
    });
    render(<App loader={loader} />);
    expect(await screen.findByText(/data\/bundles\/bad\.json/)).toBeInTheDocument();
    expect(screen.getByText(/one bundle was rejected/i)).toBeInTheDocument();
  });

  it("shows the failing file and retries on Try again", async () => {
    const loadAnswerIndex = vi
      .fn<DataLoader["loadAnswerIndex"]>()
      .mockResolvedValueOnce({ ok: false, file: "data/index.json", issues: ["fetch failed: HTTP 404"] })
      .mockResolvedValue({ ok: true, value: [] });
    render(<App loader={loaderWith({ loadAnswerIndex })} />);
    expect(await screen.findByText(/data\/index\.json/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/only what the pod left behind/i)).toBeInTheDocument();
    expect(loadAnswerIndex).toHaveBeenCalledTimes(2);
  });

  it("shows 'No such incident' with a back link for an unknown id, and focuses the heading on route change", async () => {
    render(<App loader={loaderWith()} />);
    await screen.findByText(/only what the pod left behind/i);
    act(() => {
      window.location.hash = "#/incident/nope";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    const heading = await screen.findByRole("heading", { name: "No such incident" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole("link", { name: "Back to the morgue" })).toHaveAttribute("href", "#/");
  });
});
