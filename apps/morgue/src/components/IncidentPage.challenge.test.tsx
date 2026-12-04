import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type AnswerIndex, type EvidenceBundle, type PrecomputedAnswer } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { burnName } from "../testing/burn.js";
import { IncidentPage } from "./IncidentPage.js";

/** Validates: Requirements 9.1, 9.3, 9.10, 9.11, 9.12, 9.17, 10.4, 12.14 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;

const QUESTION = "Why did the pod die?";
const FULL_FILE = "oom.full.json";
const NO_E001_FILE = "oom.without-E001.json";
const NO_E004_FILE = "oom.without-E004.json";

const C1_TEXT = "The container was killed for memory";
const C2_TEXT = "The pod was scheduled normally";
const GONE_TEXT = "No container status survives";

function make(removed: string | null, verdict: string, claims: PrecomputedAnswer["answer"]["claims"], cannot: string[]): PrecomputedAnswer {
  return {
    bundleId: bundle.bundleId,
    question: QUESTION,
    removedEvidenceId: removed,
    answer: { question: QUESTION, verdict, claims, cannotEstablish: cannot, silent: false },
    provenance: {
      model: "synthetic-model",
      providerHost: "llm.example.test",
      timestamp: "2026-01-01T00:00:00.000Z",
      attempts: 1,
      levelCapChanged: false,
      promptTrimmed: false,
      trimmedEvidenceIds: [],
      failureReasons: [],
      quotesSnapped: 0,
    },
  };
}

const C1 = {
  id: "C1",
  text: C1_TEXT,
  level: "confirmed" as const,
  citations: [{ evidenceId: "E001", quote: "OOMKilled" }],
};
const C2 = {
  id: "C2",
  text: C2_TEXT,
  level: "probable" as const,
  citations: [{ evidenceId: "E004", quote: "Successfully assigned" }],
};

const ANSWERS: Record<string, PrecomputedAnswer> = {
  [FULL_FILE]: make(null, "OOM", [C1, C2], []),
  [NO_E001_FILE]: make("E001", "UNKNOWN", [C2], [GONE_TEXT]),
  [NO_E004_FILE]: make("E004", "OOM", [C1], []),
};

const INDEX: AnswerIndex = [
  { file: FULL_FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
  { file: NO_E001_FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: "E001", verdict: "UNKNOWN", silent: false },
  { file: NO_E004_FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: "E004", verdict: "OOM", silent: false },
];

let loadAnswer: ReturnType<typeof vi.fn>;

async function renderAnswered() {
  loadAnswer = vi.fn(async (file: string) => ({ ok: true as const, value: ANSWERS[file]! }));
  const loader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: INDEX }),
    loadAnswer,
  } as unknown as DataLoader;
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
  await screen.findByText(C1_TEXT);
}

const burnButton = (id: string) => screen.queryByRole("button", { name: burnName(id) });
const burn = (id: string) => userEvent.click(screen.getByRole("button", { name: burnName(id) }));
const restore = () => screen.getByRole("button", { name: /^Restore all/ });
const ouija = () => screen.getByTestId("ouija-text");
const grave = (id: string) => document.querySelector(`[data-burned-id="${id}"]`);
const card = (id: string) => document.querySelector(`[data-evidence-id="${id}"]`);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  // Reduced motion: the board spells instantly, so tests need no animation timing.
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

describe("IncidentPage evidence challenge", () => {
  it("Burn removes the card and lists it in the Gone section (9.1, 12.14)", async () => {
    await renderAnswered();
    expect(card("E001")).not.toBeNull();
    expect(grave("E001")).toBeNull();

    await burn("E001");

    expect(card("E001")).toBeNull();
    expect(burnButton("E001")).not.toBeInTheDocument();
    const g = grave("E001");
    expect(g).not.toBeNull();
    expect(g).toHaveTextContent("E001");
    expect(g).toHaveTextContent("burned by you · ask again to see what changes");
    // The burned item moves to the Gone section and leaves the live list.
    expect(g?.closest(".gone")).not.toBeNull();
    expect(g?.closest(".evidence-cards")).toBeNull();
    expect(document.querySelector(".evidence-cards [data-burned-id]")).toBeNull();
    expect(card("E002")).not.toBeNull();
  });

  it("the Ouija text and the Parchment update after an exact single burn (9.3, 12.14)", async () => {
    await renderAnswered();
    await waitFor(() => expect(ouija()).toHaveTextContent("OOM"));
    expect(screen.getByText(C2_TEXT)).toBeInTheDocument();

    await burn("E001");

    await waitFor(() => expect(ouija()).toHaveTextContent("UNKNOWN"));
    expect(loadAnswer).toHaveBeenCalledWith(NO_E001_FILE);
    await screen.findAllByText(GONE_TEXT);
    expect(screen.queryByText(C1_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(C2_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(/rules only/i)).not.toBeInTheDocument();
  });

  it("Restore all is disabled with nothing burned and enabled with the count after a burn (9.11, 9.12)", async () => {
    await renderAnswered();
    expect(restore()).toBeDisabled();
    expect(restore()).toHaveTextContent("Restore all");
    expect(restore()).not.toHaveTextContent("burned");

    await burn("E001");

    expect(restore()).toBeEnabled();
    expect(restore()).toHaveTextContent("1 burned");
  });

  it("Restore all returns the full bundle and the full answer (9.10)", async () => {
    await renderAnswered();
    await burn("E001");
    await waitFor(() => expect(ouija()).toHaveTextContent("UNKNOWN"));

    await userEvent.click(restore());

    expect(restore()).toBeDisabled();
    expect(card("E001")).not.toBeNull();
    expect(grave("E001")).toBeNull();
    await waitFor(() => expect(ouija()).toHaveTextContent("OOM"));
    expect(await screen.findByText(C1_TEXT)).toBeInTheDocument();
    expect(screen.getByText(C2_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(GONE_TEXT)).not.toBeInTheDocument();
  });

  it("keeps the selected claim when it survives the burn (10.4)", async () => {
    await renderAnswered();
    const c2 = screen.getByRole("button", { name: new RegExp(C2_TEXT) });
    await userEvent.click(c2);
    expect(c2).toHaveAttribute("aria-pressed", "true");

    await burn("E001");
    await screen.findAllByText(GONE_TEXT);

    const after = screen.getByRole("button", { name: new RegExp(C2_TEXT) });
    expect(after).toHaveAttribute("aria-pressed", "true");
    expect(card("E004")).toHaveAttribute("data-highlighted", "true");
  });

  it("moves the selection to the new first claim when the burn removes the selected one (10.4)", async () => {
    await renderAnswered();
    // The first claim is selected by default on load.
    const c1 = screen.getByRole("button", { name: new RegExp(C1_TEXT) });
    expect(c1).toHaveAttribute("aria-pressed", "true");
    expect(card("E001")).toHaveAttribute("data-highlighted", "true");

    await burn("E001");
    await screen.findAllByText(GONE_TEXT);

    expect(screen.queryByText(C1_TEXT)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: new RegExp(C2_TEXT) })).toHaveAttribute("aria-pressed", "true"),
    );
    expect(document.querySelectorAll('[data-highlighted][data-evidence-id="E001"]')).toHaveLength(0);
    // C2 survives the restore, so it stays selected and C1 does not come back selected.
    await userEvent.click(restore());
    const back = await screen.findByRole("button", { name: new RegExp(C1_TEXT) });
    expect(back).toHaveAttribute("aria-pressed", "false");
  });

  it("writes nothing to localStorage or sessionStorage across a burn sequence (9.17)", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await renderAnswered();
    await burn("E001");
    await burn("E004");
    await userEvent.click(restore());
    await burn("E004");
    await userEvent.click(restore());

    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("two burns show the rules-only label and load no further variant (9.5)", async () => {
    await renderAnswered();
    await burn("E001");
    await screen.findAllByText(GONE_TEXT);
    expect(screen.queryByText(/rules only/i)).not.toBeInTheDocument();
    const callsAfterOne = loadAnswer.mock.calls.length;

    await burn("E004");

    expect(await screen.findByText(/rules only/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /rules only/i })).toBeInTheDocument();
    expect(restore()).toHaveTextContent("2 burned");
    expect(loadAnswer.mock.calls.length).toBe(callsAfterOne);
    expect(grave("E001")).not.toBeNull();
    expect(grave("E004")).not.toBeNull();
    // Precomputed claims no longer shown.
    expect(screen.queryByText(GONE_TEXT)).not.toBeInTheDocument();
  });
});
