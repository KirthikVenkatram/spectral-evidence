import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  parseBundle,
  type AnswerIndex,
  type Claim,
  type EvidenceBundle,
  type PrecomputedAnswer,
} from "@spectral/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { burnName } from "../testing/burn.js";
import { IncidentPage } from "./IncidentPage.js";

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");

function fixtures(): EvidenceBundle[] {
  return readdirSync(CAPTURED)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const result = parseBundle(JSON.parse(readFileSync(join(CAPTURED, f), "utf8")));
      if (!result.success) throw new Error(`fixture ${f} is invalid`);
      return result.data;
    });
}

const bundle = fixtures().find((b) => b.pod.name.startsWith("oom-ghost")) as EvidenceBundle;
const QUESTION = "Why did the pod die?";
const FILE = "oom.full.json";

function claim(id: string, level: Claim["level"], text: string): Claim {
  const item = bundle.evidence[0]!;
  return { id, text, level, citations: [{ evidenceId: item.id, quote: "q" }] };
}

function precomputed(overrides: Partial<PrecomputedAnswer["answer"]> = {}): PrecomputedAnswer {
  return {
    bundleId: bundle.bundleId,
    question: QUESTION,
    removedEvidenceId: null,
    answer: {
      question: QUESTION,
      verdict: "OOM",
      claims: [claim("C1", "probable", "The container ran out of memory")],
      cannotEstablish: ["the node memory trend"],
      silent: false,
      ...overrides,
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
  {
    file: FILE,
    bundleId: bundle.bundleId,
    question: QUESTION,
    removedEvidenceId: null,
    verdict: "OOM",
    silent: false,
  },
];

function renderPage(opts: { index?: AnswerIndex; answer?: PrecomputedAnswer | "fail" }) {
  const loadAnswer = vi.fn<DataLoader["loadAnswer"]>(async (file) =>
    opts.answer === undefined || opts.answer === "fail"
      ? { ok: false, file, issues: ["bad shape"] }
      : { ok: true, value: opts.answer },
  );
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: opts.index ?? INDEX }),
    loadAnswer,
  };
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: opts.index ?? INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
  return { loadAnswer };
}

afterEach(() => {
  cleanup();
});

describe("IncidentPage", () => {
  it("shows pod name, namespace, trigger, cluster and collectedAt (5.1)", () => {
    renderPage({});
    expect(screen.getByRole("heading", { level: 1, name: new RegExp(bundle.pod.name) })).toBeInTheDocument();
    const field = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling;
    expect(field("Namespace")).toHaveTextContent(bundle.namespace);
    expect(field("Trigger")).toHaveTextContent(bundle.trigger);
    expect(field("Cluster")).toHaveTextContent(bundle.cluster);
    expect(field("Collected at")).toHaveTextContent(bundle.collectedAt);
  });

  it("loads the full-bundle answer on 'Ask the spirits' and shows it (5.4)", async () => {
    const { loadAnswer } = renderPage({ answer: precomputed() });
    expect(screen.queryByText("The container ran out of memory")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    expect(await screen.findByText("The container ran out of memory")).toBeInTheDocument();
    expect(loadAnswer).toHaveBeenCalledWith(FILE);
    expect(screen.getByText("pre-computed")).toBeInTheDocument();
    expect(screen.getByText("synthetic-model")).toBeInTheDocument();
  });

  it("shows the instruction before asking and, after, the VerdictTile's line as the dial summary, never the claim's (7.2, 7.6, 18.1)", async () => {
    const [first, second] = [bundle.evidence[0]!.id, bundle.evidence[1]!.id];
    renderPage({
      answer: precomputed({
        claims: [
          {
            id: "C1",
            text: "The container ran out of memory",
            level: "probable",
            citations: [
              { evidenceId: first, quote: "q" },
              { evidenceId: second, quote: "q" },
            ],
          },
        ],
      }),
    });
    expect(screen.getByTestId("ouija-text")).toHaveTextContent("Pick a question, then press Summon the answer");
    expect(screen.queryByTestId("ouija-summary")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    const summary = await screen.findByTestId("ouija-summary", undefined, { timeout: 4000 });
    const tileLine = screen.getByTestId("verdict-tile").querySelector(".verdict-tile__line")?.textContent;
    expect(tileLine).toBeTruthy();
    expect(summary.textContent?.trim()).toBe(tileLine);
    expect(summary).not.toHaveTextContent(`probable, by ${first} and ${second}`);
    expect(screen.getByTestId("ouija-live")).not.toContainElement(summary);
    expect(screen.getByTestId("board-wood")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows THE SPIRITS ARE SILENT with no claims, the cannot-see list and provenance (5.10)", async () => {
    renderPage({ answer: precomputed({ silent: true, claims: [], verdict: "SILENT" }) });
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    const parchment = await screen.findByRole("region", { name: /spirits answer/i });
    expect(within(parchment).getByText("THE SPIRITS ARE SILENT")).toBeInTheDocument();
    expect(parchment.querySelector(".claim-row")).toBeNull();
    expect(screen.getByText("The spirits can't see")).toBeInTheDocument();
    expect(screen.getByText("the node memory trend")).toBeInTheDocument();
    expect(screen.getByText("pre-computed")).toBeInTheDocument();
  });

  it("shows the rules-only answer and the no-preset text when no question exists (5.11)", () => {
    renderPage({ index: [] });
    expect(screen.getByText("No pre-computed question for this incident")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Summon the answer" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /spirits answer/i })).toHaveTextContent(/rules only/i);
  });

  it("names the failed file and falls back to rules-only when the answer fails to load (5.13)", async () => {
    renderPage({ answer: "fail" });
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent(FILE);
    expect(notice).toHaveTextContent("rules-only");
    expect(screen.getByRole("region", { name: /spirits answer/i })).toHaveTextContent(/rules only/i);
  });

  it("labels hypotheses 'hypothesis' and never calls them confirmed or established (5.12)", async () => {
    renderPage({
      answer: precomputed({ claims: [claim("C1", "hypothesis", "Memory pressure may have caused the kill")] }),
    });
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    const row = (await screen.findByText("Memory pressure may have caused the kill")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("hypothesis");
    expect(row.textContent ?? "").not.toMatch(/confirmed|established/i);
  });

  it("burns a card into an Empty_Grave, counts it on Restore all, and restores (9.1, 9.11, 9.12, 10.3)", async () => {
    renderPage({ answer: precomputed() });
    await screen.findByRole("region", { name: /spirits answer/i });
    const restore = screen.getByRole("button", { name: /^Restore all/ });
    expect(restore).toBeDisabled();
    const id = bundle.evidence[0]!.id;
    await userEvent.click(screen.getByRole("button", { name: burnName(id) }));
    expect(screen.queryByRole("button", { name: burnName(id) })).not.toBeInTheDocument();
    expect(document.querySelector(`[data-burned-id="${id}"]`)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Restore all (1 burned)" })).toBeEnabled();
    expect(screen.getByRole("region", { name: /spirits answer/i })).toHaveTextContent(/rules only/i);
    await userEvent.click(screen.getByRole("button", { name: /^Restore all/ }));
    expect(screen.getByRole("button", { name: burnName(id) })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore all" })).toBeDisabled();
  });

  it("shows the fixed empty text when cannotEstablish is empty (5.8)", async () => {
    renderPage({ answer: precomputed({ cannotEstablish: [] }) });
    await userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
    await screen.findByText("The container ran out of memory");
    expect(screen.getByText("The spirits cannot see: nothing recorded as missing")).toBeInTheDocument();
  });
});
