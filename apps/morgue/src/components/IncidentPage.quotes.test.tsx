import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type AnswerIndex, type EvidenceBundle, type PrecomputedAnswer } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { IncidentPage } from "./IncidentPage.js";

/** Validates: Requirements 13.4, 13.5, 13.6, 18.10 */

const HERE = dirname(fileURLToPath(import.meta.url));
const parsed = parseBundle(
  JSON.parse(readFileSync(join(HERE, "../../../../fixtures/captured/oom-ghost.json"), "utf8")),
);
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;
const QUESTION = "Why did the pod die?";

const answer: PrecomputedAnswer = {
  bundleId: bundle.bundleId,
  question: QUESTION,
  removedEvidenceId: null,
  answer: {
    question: QUESTION,
    verdict: "OOM",
    claims: [
      { id: "C1", text: "The container was killed for memory", level: "confirmed", citations: [{ evidenceId: "E001", quote: "OOMKilled" }] },
      { id: "C2", text: "The pod was scheduled normally", level: "probable", citations: [{ evidenceId: "E004", quote: "Successfully assigned" }] },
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
  { file: "a.json", bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

async function renderAnswered() {
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: INDEX }),
    loadAnswer: async () => ({ ok: true, value: answer }),
  };
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
  await screen.findByText("The container was killed for memory");
}

const cardQuery = (id: string, sel: string) =>
  document.querySelector(`[data-evidence-id="${id}"] ${sel}`);

describe("selected vs unselected quote marking in the DOM (13.4, 13.5, 18.10)", () => {
  it("marks the selected claim's quote as mark.quote-mark and the other claim's as quote-cited", async () => {
    await renderAnswered();
    // The first claim is selected by default on load.
    expect(cardQuery("E001", "mark.quote-mark")?.textContent).toBe("OOMKilled");
    expect(cardQuery("E004", "mark.quote-mark")).toBeNull();
    expect(cardQuery("E004", ".quote-cited")?.textContent).toBe("Successfully assigned");
  });

  it("swaps the marking when the other claim is selected", async () => {
    await renderAnswered();
    await userEvent.click(screen.getByRole("button", { name: /scheduled normally/ }));
    expect(cardQuery("E004", "mark.quote-mark")?.textContent).toBe("Successfully assigned");
    expect(cardQuery("E001", "mark.quote-mark")).toBeNull();
    expect(cardQuery("E001", ".quote-cited")?.textContent).toBe("OOMKilled");
  });

  it("sets aria-pressed on the selected headline only (13.6)", async () => {
    await renderAnswered();
    const c1 = screen.getByRole("button", { name: /killed for memory/ });
    const c2 = screen.getByRole("button", { name: /scheduled normally/ });
    // C1 is selected by default on load.
    expect(c1).toHaveAttribute("aria-pressed", "true");
    expect(c2).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(c2);
    expect(c1).toHaveAttribute("aria-pressed", "false");
    expect(c2).toHaveAttribute("aria-pressed", "true");
  });
});

describe("no violet remains in migrated CSS (18.10)", () => {
  const violet = /167 139 250|#a78bfa|#8b5cf6|#7c3aed|#c4b5fd|var\(--violet\)|aurora-violet/i;

  function cssFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? cssFiles(join(dir, e.name))
        : e.name.endsWith(".css") && !e.name.startsWith("Aurora")
          ? [join(dir, e.name)]
          : [],
    );
  }

  it.each(
    cssFiles(join(HERE, "..")).filter((f) => !f.endsWith("tokens.css")),
  )("%s has no violet colour or --violet reference", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(violet);
  });
});
