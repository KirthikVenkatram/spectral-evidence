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

/** Validates: Requirements 9.1, 9.2, 9.3, 9.4 */

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;

const QUESTION = "Why did the pod die?";
const FULL_FILE = "oom.full.json";
const NO_E001_FILE = "oom.without-E001.json";
const C1_TEXT = "The container was killed for memory";
const C2_TEXT = "The pod was scheduled normally";

function make(removed: string | null, claimText: string): PrecomputedAnswer {
  return {
    bundleId: bundle.bundleId,
    question: QUESTION,
    removedEvidenceId: removed,
    answer: {
      question: QUESTION,
      verdict: "OOM",
      claims: [
        {
          id: "C1",
          text: claimText,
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

const ANSWERS: Record<string, PrecomputedAnswer> = {
  [FULL_FILE]: make(null, C1_TEXT),
  [NO_E001_FILE]: make("E001", C2_TEXT),
};

const INDEX: AnswerIndex = [
  { file: FULL_FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
  { file: NO_E001_FILE, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: "E001", verdict: "OOM", silent: false },
];

function renderPage(opts: { index?: AnswerIndex; failLoad?: boolean } = {}) {
  const loader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: opts.index ?? INDEX }),
    loadAnswer: vi.fn(async (file: string) =>
      opts.failLoad ? { ok: false as const, file, issues: ["bad shape"] } : { ok: true as const, value: ANSWERS[file]! },
    ),
  } as unknown as DataLoader;
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: opts.index ?? INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
}

const summon = () => userEvent.click(screen.getByRole("button", { name: "Summon the answer" }));
const burn = (id: string) => userEvent.click(screen.getByRole("button", { name: burnName(id) }));
const answerHeading = () => screen.getByRole("heading", { level: 2, name: /spirits answer/i });

/** Elements whose own text nodes contain "rules only" (case-insensitive), so ancestors are not counted. */
function rulesOnlyElements(): Element[] {
  return Array.from(document.body.querySelectorAll("*")).filter((el) =>
    Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && /rules only/i.test(n.textContent ?? "")),
  );
}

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

describe("IncidentPage Rules_Only label", () => {
  it("is present inside the answer heading after two burns (9.1, 9.2, 9.3)", async () => {
    renderPage();
    await summon();
    await screen.findByText(C1_TEXT);
    await burn("E001");
    await screen.findByText(C2_TEXT);
    await burn("E004");

    await waitFor(() => expect(answerHeading()).toHaveTextContent(/rules only/i));
    expect(rulesOnlyElements()).toHaveLength(1);
  });

  it("is present for a single burn with no matching variant (9.2)", async () => {
    renderPage();
    await summon();
    await screen.findByText(C1_TEXT);
    await burn("E002");

    await waitFor(() => expect(answerHeading()).toHaveTextContent(/rules only/i));
    expect(rulesOnlyElements()).toHaveLength(1);
  });

  it("is present when the pre-computed load fails (9.2)", async () => {
    renderPage({ failLoad: true });
    await summon();
    await screen.findByRole("alert");

    expect(answerHeading()).toHaveTextContent(/rules only/i);
    expect(rulesOnlyElements()).toHaveLength(1);
  });

  it("is present for a bundle with no preset question (9.2)", () => {
    renderPage({ index: [] });

    expect(answerHeading()).toHaveTextContent(/rules only/i);
    expect(rulesOnlyElements()).toHaveLength(1);
  });

  it("is absent for a matching variant (9.3)", async () => {
    renderPage();
    await summon();
    await screen.findByText(C1_TEXT);
    await burn("E001");
    await screen.findByText(C2_TEXT);

    expect(rulesOnlyElements()).toHaveLength(0);
  });

  it("is absent for the full pre-computed answer, and the verdict tile never says it (9.3, 9.4)", async () => {
    renderPage();
    await summon();
    await screen.findByText(C1_TEXT);

    expect(rulesOnlyElements()).toHaveLength(0);
    expect(screen.getByTestId("verdict-tile").textContent?.toLowerCase()).not.toContain("rules only");
  });
});

/** Validates: Requirements 13.6, 14.7, 10.1, 8.5 */

const CHALLENGE_FULL = "oom.challenge.full.json";
const CHALLENGE_NO_E001 = "oom.challenge.without-E001.json";
const CHALLENGE_NO_E004 = "oom.challenge.without-E004.json";
const FULL_TEXT = "The container was killed for memory";
const GONE_TEXT = "No container status survives";
const SURVIVOR_TEXT = "The pod was scheduled normally";

function variant(
  removed: string | null,
  verdict: string,
  claims: PrecomputedAnswer["answer"]["claims"],
  cannot: string[],
): PrecomputedAnswer {
  const base = make(removed, "unused");
  return { ...base, answer: { question: QUESTION, verdict, claims, cannotEstablish: cannot, silent: false } };
}

const C_OOM = {
  id: "C1",
  text: FULL_TEXT,
  level: "confirmed" as const,
  citations: [
    { evidenceId: "E001", quote: "OOMKilled" },
    { evidenceId: "E010", quote: "kubelet is posting ready status" },
  ],
};
const C_SCHEDULED = {
  id: "C2",
  text: SURVIVOR_TEXT,
  level: "probable" as const,
  citations: [{ evidenceId: "E004", quote: "Successfully assigned" }],
};
// Synthetic variant: it still cites the burned E001, so its chip must read "burned".
const C_SCHEDULED_STALE = {
  ...C_SCHEDULED,
  citations: [...C_SCHEDULED.citations, { evidenceId: "E001", quote: "OOMKilled" }],
};

const CHALLENGE_ANSWERS: Record<string, PrecomputedAnswer> = {
  [CHALLENGE_FULL]: variant(null, "OOM", [C_OOM, C_SCHEDULED], []),
  [CHALLENGE_NO_E001]: variant("E001", "UNKNOWN", [C_SCHEDULED_STALE], [GONE_TEXT]),
  [CHALLENGE_NO_E004]: variant("E004", "OOM", [C_OOM], []),
};

const CHALLENGE_INDEX: AnswerIndex = [
  { file: CHALLENGE_FULL, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: null, verdict: "OOM", silent: false },
  { file: CHALLENGE_NO_E001, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: "E001", verdict: "UNKNOWN", silent: false },
  { file: CHALLENGE_NO_E004, bundleId: bundle.bundleId, question: QUESTION, removedEvidenceId: "E004", verdict: "OOM", silent: false },
];

async function renderChallenge() {
  const loader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: CHALLENGE_INDEX }),
    loadAnswer: vi.fn(async (file: string) => ({ ok: true as const, value: CHALLENGE_ANSWERS[file]! })),
  } as unknown as DataLoader;
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: CHALLENGE_INDEX, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
  await summon();
  await screen.findByText(FULL_TEXT);
}

const liveCard = (id: string) => document.querySelector<HTMLElement>(`.evidence-cards [data-evidence-id="${id}"]`);
const gone = (id: string) => document.querySelector(`.gone [data-burned-id="${id}"]`);
const ribbonHeading = () => screen.getByRole("heading", { name: "What changed" });
const restoreAll = () => screen.getByRole("button", { name: /^Restore all/ });

describe("IncidentPage Evidence Challenge regression", () => {
  it("burning a cited card removes it from the live list, lists it in Gone, updates the verdict, shows the ribbon and focuses its heading (13.6, 14.7, 10.1)", async () => {
    await renderChallenge();
    expect(liveCard("E001")?.getAttribute("data-cited")).toBe("true");
    expect(screen.queryByTestId("change-summary")).not.toBeInTheDocument();

    await burn("E001");

    expect(liveCard("E001")).toBeNull();
    expect(gone("E001")).not.toBeNull();
    await waitFor(() => expect(screen.getByTestId("ouija-text")).toHaveTextContent("UNKNOWN"));
    await screen.findAllByText(GONE_TEXT);
    expect(screen.getByTestId("verdict-tile")).toHaveTextContent("UNKNOWN");
    expect(screen.getByTestId("change-summary")).toBeInTheDocument();
    await waitFor(() => expect(ribbonHeading()).toHaveFocus());
    expect(screen.getByText("E001 burned", { selector: ".change-summary__tag" })).toBeInTheDocument();
  });

  it("burning a row removes it from the live list, lists it in Gone, shows the ribbon and focuses its heading (13.6, 14.7, 10.1)", async () => {
    await renderChallenge();
    const row = liveCard("E002");
    expect(row).not.toBeNull();
    expect(row?.classList.contains("evidence-row")).toBe(true);

    await burn("E002");

    expect(liveCard("E002")).toBeNull();
    expect(gone("E002")).not.toBeNull();
    await screen.findByTestId("change-summary");
    await waitFor(() => expect(ribbonHeading()).toHaveFocus());
    expect(screen.getByText("E002 burned", { selector: ".change-summary__tag" })).toBeInTheDocument();
  });

  it("Restore all restores a burned cited card and a burned row (13.6)", async () => {
    await renderChallenge();
    await burn("E001");
    await screen.findAllByText(GONE_TEXT);
    await burn("E002");
    await waitFor(() => expect(restoreAll()).toHaveTextContent("2 burned"));

    await userEvent.click(restoreAll());

    expect(restoreAll()).toBeDisabled();
    expect(liveCard("E001")).not.toBeNull();
    expect(liveCard("E002")).not.toBeNull();
    expect(gone("E001")).toBeNull();
    expect(gone("E002")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("ouija-text")).toHaveTextContent("OOM"));
    expect(await screen.findByText(FULL_TEXT)).toBeInTheDocument();
  });

  it("selecting a claim scrolls to its first cited card (10.1)", async () => {
    await renderChallenge();
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    const claim = screen.getByRole("button", { name: new RegExp(FULL_TEXT) });
    // Selected by default on load, without scrolling the board.
    expect(claim).toHaveAttribute("aria-pressed", "true");
    expect(scroll).not.toHaveBeenCalled();
    await userEvent.click(claim);
    scroll.mockClear();

    await userEvent.click(claim);

    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts[0]).toBe(liveCard("E001"));
  });

  it("a citation chip focuses its card (8.5)", async () => {
    await renderChallenge();
    await userEvent.click(screen.getByRole("button", { name: /^E010/ }));
    expect(liveCard("E010")).toHaveFocus();
  });

  it("a chip for burned evidence shows 'burned' and is not a button (8.5)", async () => {
    await renderChallenge();
    await burn("E001");
    await screen.findAllByText(GONE_TEXT);

    const chip = await screen.findByText("E001 burned", { selector: ".citation-chip--burned" });
    expect(chip.tagName).not.toBe("BUTTON");
    expect(screen.getByRole("button", { name: /^E004/ })).toBeInTheDocument();
  });
});
