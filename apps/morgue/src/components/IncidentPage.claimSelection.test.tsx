import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type AnswerIndex, type EvidenceBundle, type PrecomputedAnswer } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { IncidentPage } from "./IncidentPage.js";
import { PREVIEW_CHARS } from "./EvidenceCard.js";

/** Validates: Requirements 7.2, 7.3, 7.5, 7.6, 7.7, 7.11, 12.13 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;

const QUESTION = "Why did the pod die?";
const FILE = "oom.full.json";

const content = (id: string): string => bundle.evidence.find((e) => e.id === id)!.content;

// Quotes taken verbatim from the captured evidence.
const Q_OOM = "OOMKilled";
const Q_SCHEDULED = "Successfully assigned";
const Q_COLLAPSED = "kubelet is posting ready status";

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
          citations: [
            { evidenceId: "E001", quote: Q_OOM },
            { evidenceId: "E010", quote: Q_COLLAPSED },
          ],
        },
        {
          id: "C2",
          text: "The pod was scheduled normally",
          level: "probable",
          citations: [{ evidenceId: "E004", quote: Q_SCHEDULED }],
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
  { file: FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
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

const claimButton = (text: string) => screen.getByRole("button", { name: new RegExp(text) });
const card = (id: string): HTMLElement => {
  const el = document.querySelector<HTMLElement>(`[data-evidence-id="${id}"]`);
  if (!el) throw new Error(`no card ${id}`);
  return el;
};
/** The first claim is selected on load. Clears it so a test can start from no selection. */
async function deselectDefault() {
  const first = claimButton("killed for memory");
  expect(first).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(first);
  expect(first).toHaveAttribute("aria-pressed", "false");
}
const marks = (el: HTMLElement) => Array.from(el.querySelectorAll("mark")).map((m) => m.textContent);

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
});

describe("IncidentPage claim selection", () => {
  it("fixture sanity: the collapsed quote lies beyond the preview and every quote is verbatim", () => {
    expect(content("E010").indexOf(Q_COLLAPSED) + Q_COLLAPSED.length).toBeGreaterThan(PREVIEW_CHARS);
    expect(content("E001")).toContain(Q_OOM);
    expect(content("E004")).toContain(Q_SCHEDULED);
  });

  for (const [name, activate] of [
    ["click", async (el: HTMLElement) => userEvent.click(el)],
    [
      "Enter",
      async (el: HTMLElement) => {
        el.focus();
        await userEvent.keyboard("{Enter}");
      },
    ],
    [
      "Space",
      async (el: HTMLElement) => {
        el.focus();
        await userEvent.keyboard(" ");
      },
    ],
  ] as const) {
    it(`${name} on a claim highlights cited cards and marks exact quotes (7.2, 7.3, 7.11)`, async () => {
      await renderAnswered();
      await deselectDefault();
      await activate(claimButton("killed for memory"));

      expect(claimButton("killed for memory")).toHaveAttribute("aria-pressed", "true");
      expect(card("E001")).toHaveAttribute("data-highlighted", "true");
      expect(card("E010")).toHaveAttribute("data-highlighted", "true");
      expect(card("E004")).not.toHaveAttribute("data-highlighted");
      expect(card("E002")).not.toHaveAttribute("data-highlighted");

      expect(marks(card("E001"))).toEqual([Q_OOM]);
      expect(marks(card("E010"))).toEqual([Q_COLLAPSED]);
      expect(marks(card("E004"))).toEqual([]);

      expect(card("E001")).toHaveTextContent("cited by claim C1");
      expect(card("E010")).toHaveTextContent("cited by claim C1");
      expect(card("E004")).not.toHaveTextContent("cited by claim");
    });
  }

  it("selecting another claim moves the highlights and marks", async () => {
    await renderAnswered();
    // C1 is selected by default on load.
    await userEvent.click(claimButton("scheduled normally"));
    expect(card("E001")).not.toHaveAttribute("data-highlighted");
    expect(marks(card("E001"))).toEqual([]);
    expect(card("E004")).toHaveAttribute("data-highlighted", "true");
    expect(marks(card("E004"))).toEqual([Q_SCHEDULED]);
    expect(card("E004")).toHaveTextContent("cited by claim C2");
  });

  it("reactivating the selected claim clears highlights and marks (7.6)", async () => {
    await renderAnswered();
    const button = claimButton("killed for memory");
    // Selected by default on load.
    expect(card("E001")).toHaveAttribute("data-highlighted", "true");
    await userEvent.click(button);

    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(document.querySelectorAll("[data-highlighted]")).toHaveLength(0);
    expect(document.querySelectorAll("mark")).toHaveLength(0);
    expect(screen.queryByText(/cited by claim/)).not.toBeInTheDocument();
  });

  it("exposes accessible text 'cited by claim <id>' (7.11)", async () => {
    await renderAnswered();
    await deselectDefault();
    expect(screen.queryByText("cited by claim C1")).not.toBeInTheDocument();
    await userEvent.click(claimButton("killed for memory"));
    expect(screen.getAllByText("cited by claim C1")).toHaveLength(2);
  });

  it("a quote beyond the preview is shown in a focused excerpt, and Show full content expands it (7.7)", async () => {
    await renderAnswered();
    await deselectDefault();
    const e010 = card("E010");
    const pre = () => e010.querySelector("pre");
    expect(pre()).toHaveAttribute("data-excerpt", "true");
    expect(pre()).toHaveAttribute("data-truncated", "true");
    expect(e010).toHaveTextContent(Q_COLLAPSED);

    await userEvent.click(claimButton("killed for memory"));
    expect(marks(e010)).toEqual([Q_COLLAPSED]);

    await userEvent.click(within(e010).getByRole("button", { name: "Show full content" }));
    expect(pre()).not.toHaveAttribute("data-truncated");
    expect(pre()?.textContent).toBe(content("E010"));
    expect(marks(e010)).toEqual([Q_COLLAPSED]);
  });

  it("clicking a citation chip moves focus to its card (7.5)", async () => {
    await renderAnswered();
    await userEvent.click(screen.getByRole("button", { name: /^E010/ }));
    expect(card("E010")).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "E004" }));
    expect(card("E004")).toHaveFocus();
  });
});
