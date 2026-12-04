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

describe("App shell", () => {
  it("renders the aurora behind a single main landmark", async () => {
    render(<App loader={loader} />);
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-variant", "home");
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByTestId("aurora")).not.toContainElement(screen.getByRole("main"));
    await screen.findByText(/only what the pod left behind/i);
  });

  it("switches the aurora variant on an incident route", async () => {
    render(<App loader={loader} />);
    await screen.findByText(/only what the pod left behind/i);
    act(() => {
      window.location.hash = "#/incident/nope";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByRole("heading", { name: "No such incident" });
    expect(screen.getByTestId("aurora")).toHaveAttribute("data-variant", "incident");
  });
});
