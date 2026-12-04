import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type AnswerIndex, type EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { burnName } from "../testing/burn.js";
import { IncidentPage } from "./IncidentPage.js";

/** Validates: Requirements 12.7, 12.8, 14.6 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;

function renderPage() {
  const loader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: [] }),
    loadAnswer: async () => ({ ok: false }),
  } as unknown as DataLoader;
  const index: AnswerIndex = [];
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: index, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
}

const firstCard = () => document.querySelector<HTMLElement>("[data-evidence-id]");

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("IncidentPage focus management", () => {
  it("focuses the What changed heading after a burn (12.7, 14.6)", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    const heading = await screen.findByRole("heading", { name: "What changed" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("focuses the first evidence card after the header Restore all (12.8)", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    await screen.findByRole("heading", { name: "What changed" });
    await userEvent.click(screen.getByRole("button", { name: /^Restore all/ }));
    await waitFor(() => expect(firstCard()).toHaveFocus());
  });

  it("focuses the first evidence card after the in-panel Restore all link (12.8)", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    await screen.findByRole("heading", { name: "What changed" });
    await userEvent.click(screen.getByRole("link", { name: "Restore all" }));
    await waitFor(() => expect(firstCard()).toHaveFocus());
    expect(firstCard()).toHaveAttribute("tabindex", "-1");
  });
});
