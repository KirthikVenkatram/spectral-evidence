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
import { ChangeSummary } from "./ChangeSummary.js";
import { IncidentPage, NEXT_ACTION_TEXT } from "./IncidentPage.js";

/** Validates: Requirements 9.6, 9.7, 9.8, 9.9, 10.1, 10.2, 10.7, 12.14 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;

const QUESTION = "Why did the pod die?";
const LESS = "The spirits are less certain: the evidence that supported this answer is gone";
const FULL_FILE = "oom.full.json";
const NO_E001_FILE = "oom.without-E001.json";
const NO_E002_FILE = "oom.without-E002.json";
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
  [NO_E002_FILE]: make("E002", "OOM", [C1, C2], []),
};
const entry = (file: string, removed: string | null, verdict: string) => ({
  file,
  bundleId: bundle.bundleId,
  question: QUESTION,
  removedEvidenceId: removed,
  verdict,
  silent: false,
});
const INDEX: AnswerIndex = [
  entry(FULL_FILE, null, "OOM"),
  entry(NO_E001_FILE, "E001", "UNKNOWN"),
  entry(NO_E004_FILE, "E004", "OOM"),
  entry(NO_E002_FILE, "E002", "OOM"),
];

async function renderAnswered() {
  const loadAnswer = vi.fn(async (file: string) => ({ ok: true as const, value: ANSWERS[file]! }));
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

const burn = (id: string) => userEvent.click(screen.getByRole("button", { name: burnName(id) }));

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

describe("IncidentPage change summary", () => {
  it("lists claim and verdict changes after a burn (9.6, 9.7, 9.8)", async () => {
    await renderAnswered();
    expect(screen.queryByTestId("change-summary")).not.toBeInTheDocument();
    await burn("E001");
    const summary = await screen.findByTestId("change-summary");
    // Lines diff the live classifier findings (stable ids), never the LLM claim ids.
    expect(summary).toHaveTextContent("oom: confirmed → gone");
    expect(summary).not.toHaveTextContent("C1:");
    expect(summary).toHaveTextContent("verdict: OOM → UNKNOWN");
    expect(summary).toHaveTextContent(GONE_TEXT);
  });

  it("says nothing changed when the burn changes nothing (9.9)", async () => {
    await renderAnswered();
    await burn("E002");
    const summary = await screen.findByTestId("change-summary");
    expect(summary).toHaveTextContent("No change: the remaining evidence supports the same answer");
    expect(summary.querySelectorAll("li")).toHaveLength(1);
    expect(summary).toHaveTextContent("verdict: OOM (unchanged)");
  });

  it("moves focus to the summary heading after a burn (10.1)", async () => {
    await renderAnswered();
    await burn("E004");
    const heading = await screen.findByRole("heading", { name: "What changed" });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("shows the less-certain message when the verdict lowers to UNKNOWN (10.7)", async () => {
    await renderAnswered();
    await burn("E001");
    expect(await screen.findByText(LESS)).toBeInTheDocument();
  });

  it("omits the less-certain message when the verdict stays (10.7)", async () => {
    await renderAnswered();
    await burn("E004");
    await screen.findByTestId("change-summary");
    expect(screen.queryByText(LESS)).not.toBeInTheDocument();
  });

  it("shows the next action text (10.2)", async () => {
    await renderAnswered();
    await burn("E004");
    await screen.findByTestId("change-summary");
    expect(NEXT_ACTION_TEXT).toBe("Burn another card, ask a different question, or Restore all");
    expect(screen.getByTestId("change-summary-next")).toHaveTextContent(NEXT_ACTION_TEXT);
  });
});

describe("ChangeSummary component", () => {
  it("renders lines as plain text, not HTML", () => {
    render(<ChangeSummary lines={[{ kind: "cannotEstablish", text: "<b>x</b>" }]} />);
    expect(screen.getByText("<b>x</b>")).toBeInTheDocument();
    expect(document.querySelector("li b")).toBeNull();
  });
});
