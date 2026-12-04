import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type AnswerIndex, type EvidenceBundle, type PrecomputedAnswer } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { IncidentPage } from "./IncidentPage.js";

/** Validates: Requirements 13.1, 13.2, 13.3, 13.7, 16.11 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;
const QUESTION = "Why did the pod die?";

function answer(): PrecomputedAnswer {
  return {
    bundleId: bundle.bundleId,
    question: QUESTION,
    removedEvidenceId: null,
    answer: {
      question: QUESTION,
      verdict: "OOM",
      claims: [
        {
          id: "C1",
          text: "The container was killed for memory",
          level: "confirmed",
          citations: [{ evidenceId: "E001", quote: "OOMKilled" }],
        },
        {
          id: "C2",
          text: "The pod was scheduled normally",
          level: "probable",
          citations: [{ evidenceId: "E004", quote: "Successfully assigned" }],
        },
      ],
      cannotEstablish: [],
      silent: false,
    },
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

const INDEX: AnswerIndex = [
  { file: "a.json", bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
];

async function renderAnswered() {
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: INDEX }),
    loadAnswer: async () => ({ ok: true, value: answer() }),
  };
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
  await screen.findByText("The container was killed for memory");
}

function stubMatchMedia(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("min-width") || (reduced && query.includes("prefers-reduced-motion")),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const card = (id: string): HTMLElement => document.querySelector<HTMLElement>(`[data-evidence-id="${id}"]`)!;
const overlay = () => screen.queryByTestId("thread-overlay");

let scroll: ReturnType<typeof vi.fn>;
const original = window.matchMedia;

beforeEach(() => {
  scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView;
  stubMatchMedia(false);
});

afterEach(() => {
  cleanup();
  window.matchMedia = original;
});

describe("IncidentPage Threads_Toggle (13.1, 13.2)", () => {
  it("is on by default and flips aria-pressed, the overlay and the glow switch", async () => {
    await renderAnswered();
    const t = document.querySelector<HTMLElement>(".threads-toggle")!;
    const columns = document.querySelector<HTMLElement>(".incident__columns")!;
    expect(t).toHaveAttribute("aria-pressed", "true");
    expect(overlay()).not.toBeNull();
    expect(columns).toHaveAttribute("data-threads", "on");

    await userEvent.click(t);
    expect(t).toHaveAttribute("aria-pressed", "false");
    expect(overlay()).toBeNull();
    expect(columns).toHaveAttribute("data-threads", "off");

    await userEvent.click(t);
    expect(t).toHaveAttribute("aria-pressed", "true");
    expect(overlay()).not.toBeNull();
    expect(columns).toHaveAttribute("data-threads", "on");
  });

  it("works from the keyboard", async () => {
    await renderAnswered();
    const t = document.querySelector<HTMLElement>(".threads-toggle")!;
    t.focus();
    await userEvent.keyboard("{Enter}");
    expect(t).toHaveAttribute("aria-pressed", "false");
    await userEvent.keyboard(" ");
    expect(t).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the claim selected and its card marked while Threads are off", async () => {
    await renderAnswered();
    await userEvent.click(document.querySelector<HTMLElement>(".threads-toggle")!);
    // The first claim is selected by default and stays selected with Threads off.
    expect(screen.getByRole("button", { name: /killed for memory/ })).toHaveAttribute("aria-pressed", "true");
    expect(card("E001")).toHaveAttribute("data-highlighted", "true");
    expect(overlay()).toBeNull();
  });
});

describe("IncidentPage claim selection by chip and row (13.3)", () => {
  it("a chip click selects its claim and keeps it selected on a second click", async () => {
    await renderAnswered();
    const chip = screen.getByRole("button", { name: /^E004/ });
    await userEvent.click(chip);
    expect(screen.getByRole("button", { name: /scheduled normally/ })).toHaveAttribute("aria-pressed", "true");
    expect(card("E004")).toHaveAttribute("data-highlighted", "true");
    await userEvent.click(chip);
    expect(screen.getByRole("button", { name: /scheduled normally/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("Enter and Space on a chip select its claim", async () => {
    await renderAnswered();
    const chip = screen.getByRole("button", { name: /^E001/ });
    chip.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: /killed for memory/ })).toHaveAttribute("aria-pressed", "true");

    const other = screen.getByRole("button", { name: "E004" });
    other.focus();
    await userEvent.keyboard(" ");
    expect(screen.getByRole("button", { name: /scheduled normally/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /killed for memory/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("Enter on a supporting-fact row selects that claim", async () => {
    await renderAnswered();
    const row = screen.getByRole("button", { name: /scheduled normally/ });
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(card("E004")).toHaveAttribute("data-highlighted", "true");
  });
});

describe("IncidentPage scroll on selection (13.7)", () => {
  it("scrolls the first cited card smoothly", async () => {
    await renderAnswered();
    scroll.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /scheduled normally/ }));
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts.at(-1)).toBe(card("E004"));
    expect(scroll.mock.calls.at(-1)![0]).toMatchObject({ behavior: "smooth" });
  });

  it("scrolls instantly under reduced motion", async () => {
    stubMatchMedia(true);
    await renderAnswered();
    scroll.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /scheduled normally/ }));
    expect(scroll.mock.calls.at(-1)![0]).toMatchObject({ behavior: "instant" });
  });
});
