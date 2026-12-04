import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type AnswerIndex, type EvidenceBundle, type PrecomputedAnswer } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { clearMatchMedia } from "../testing/motion.js";
import { IncidentPage } from "./IncidentPage.js";

/** Validates: Requirements 9.8, 9.9, 9.10, 9.11 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");

function oomBundle(): EvidenceBundle {
  for (const f of readdirSync(CAPTURED).filter((n) => n.endsWith(".json"))) {
    const result = parseBundle(JSON.parse(readFileSync(join(CAPTURED, f), "utf8")));
    if (result.success && result.data.pod.name.startsWith("oom-ghost")) return result.data;
  }
  throw new Error("oom-ghost fixture missing");
}

const bundle = oomBundle();
const QUESTION = "Why did the pod die?";
const FILE = "oom.full.json";

const answer: PrecomputedAnswer = {
  bundleId: bundle.bundleId,
  question: QUESTION,
  removedEvidenceId: null,
  answer: {
    question: QUESTION,
    verdict: "OOM",
    claims: [
      {
        id: "C1",
        text: "The container ran out of memory",
        level: "probable",
        citations: [{ evidenceId: bundle.evidence[0]!.id, quote: "q" }],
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

const INDEX: AnswerIndex = [
  { file: FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
];

function renderPage(): void {
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: INDEX }),
    loadAnswer: vi.fn<DataLoader["loadAnswer"]>(async () => ({ ok: true, value: answer })),
  };
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
}

const summon = () => screen.getByRole("button", { name: "Summon the answer" });

beforeEach(() => clearMatchMedia());
afterEach(cleanup);

describe("Summon button while the board spells (Req 9.9, 9.10)", () => {
  it("is busy while the load spelling runs, then enabled and idle", async () => {
    renderPage();
    await waitFor(() => expect(summon()).toHaveAttribute("aria-busy", "true"));
    await waitFor(() => expect(summon()).toHaveAttribute("aria-busy", "false"), { timeout: 5000 });
    expect(summon()).toBeEnabled();
  });

  it("is disabled with aria-busy=true while spelling, then enabled and not busy again", async () => {
    renderPage();
    await userEvent.click(summon());
    await waitFor(() => expect(summon()).toHaveAttribute("aria-busy", "true"));
    expect(summon()).toBeDisabled();
    await waitFor(() => expect(summon()).toHaveAttribute("aria-busy", "false"), { timeout: 5000 });
    expect(summon()).toBeEnabled();
  });
});

describe("Single announcement (Req 9.11)", () => {
  it("announces the whole word once in one polite region, never per letter", async () => {
    renderPage();
    const regions = document.querySelectorAll('[data-testid="ouija-live"]');
    expect(regions).toHaveLength(1);
    const region = screen.getByTestId("ouija-live");
    expect(region).toHaveAttribute("aria-live", "polite");

    const seen: string[] = [];
    const observer = new MutationObserver(() => {
      const t = region.textContent ?? "";
      if (t !== "" && seen[seen.length - 1] !== t) seen.push(t);
    });
    observer.observe(region, { childList: true, subtree: true, characterData: true });

    await userEvent.click(summon());
    await waitFor(() => expect(screen.getByTestId("ouija-text")).toHaveAttribute("data-state", "done"), { timeout: 5000 });
    observer.disconnect();

    expect(seen).toEqual(["OOM"]);
    expect(region.textContent).toBe("OOM");
  });
});
