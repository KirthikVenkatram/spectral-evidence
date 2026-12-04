import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App.js";
import type { DataLoader } from "./data/loader.js";

const loader: DataLoader = {
  loadBundles: async () => ({ bundles: [], rejected: [] }),
  loadAnswerIndex: async () => ({ ok: true, value: [] }),
  loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
};

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("#/local route with nothing in memory", () => {
  it("redirects home", async () => {
    window.location.hash = "#/local/unknown-id";
    render(<App loader={loader} />);
    await screen.findByText(/only what the pod left behind/i);
    await act(async () => {});
    expect(window.location.hash).toBe("#/");
  });
});
