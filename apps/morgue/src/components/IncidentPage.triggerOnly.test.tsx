import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnswerIndex, PrecomputedAnswer } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { bundleByPod } from "../testing/fixtures.js";
import { IncidentPage } from "./IncidentPage.js";

/** Validates: Requirements 6.10, 18.11 */

const bundle = bundleByPod("payments-worker-744897fb67-p29tq");
const QUESTION = "Why did the pod die?";
const FILE = "deleted.full.json";
const EXPECTED = "DELETED · from trigger pod_deleted";

const answer: PrecomputedAnswer = {
  bundleId: bundle.bundleId,
  question: QUESTION,
  removedEvidenceId: null,
  answer: { question: QUESTION, verdict: "DELETED", claims: [], cannotEstablish: [], silent: false },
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
  { file: FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "DELETED", silent: false },
];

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

describe("trigger-only verdict wording", () => {
  it("VerdictTile and the board summary both read the same text for a deleted pod", async () => {
    const loader = {
      loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
      loadAnswerIndex: async () => ({ ok: true, value: INDEX }),
      loadAnswer: async () => ({ ok: true as const, value: answer }),
    } as unknown as DataLoader;
    render(
      <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: INDEX, loader }}>
        <IncidentPage bundle={bundle} />
      </DataContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    const summary = await screen.findByTestId("ouija-summary");
    expect(summary.textContent?.trim()).toBe(EXPECTED);
    expect(screen.getByTestId("verdict-tile").textContent).toContain(EXPECTED);
  });
});
