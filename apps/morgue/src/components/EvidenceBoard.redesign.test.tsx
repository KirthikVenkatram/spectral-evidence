import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withoutEvidence } from "@spectral/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { citedIdSet } from "../domain/claimSource.js";
import { burnName } from "../testing/burn.js";
import { bundleByPod, publicAnswer, publicAnswerIndex } from "../testing/fixtures.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { PREVIEW_CHARS } from "./EvidenceCard.js";
import { DISSOLVE_MS, DISSOLVE_SAFETY_MS, EvidenceBoard, NOTHING_MISSING_TEXT, NO_CITED_TEXT } from "./EvidenceBoard.js";

afterEach(cleanup);

const bundle = bundleByPod("payments-worker-744897fb67-rqszf");
const index = publicAnswerIndex();
const full = publicAnswer(index.find((e) => e.bundleId === bundle.bundleId && e.removedEvidenceId === null)!.file);
const claims = full.answer.claims;
const cited = citedIdSet(claims);

function renderBoard(props: Partial<React.ComponentProps<typeof EvidenceBoard>> = {}) {
  return render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} {...props} />);
}

const ids = (selector: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(selector)).map((el) => el.dataset["evidenceId"]);

describe("EvidenceBoard cited cards and rows", () => {
  it("shows cited items as cards and the rest as rows, each group in ID order", () => {
    renderBoard();
    expect(ids("article[data-evidence-id]")).toEqual(["E001", "E006", "E009", "E010"]);
    expect(ids(".evidence-row[data-evidence-id]")).toEqual(["E002", "E003", "E004", "E005", "E007", "E008", "E011", "E012"]);
  });

  it("marks each card with the claims that cite it", () => {
    renderBoard();
    const e001 = document.querySelector('article[data-evidence-id="E001"]') as HTMLElement;
    expect(within(e001).getByText("cited · a1 a2")).toBeInTheDocument();
    const e010 = document.querySelector('article[data-evidence-id="E010"]') as HTMLElement;
    expect(within(e010).getByText("cited · a3")).toBeInTheDocument();
  });

  it("shows 'cited' as text and pulses via data-cited, so the state is not colour or motion only", () => {
    renderBoard();
    const card = document.querySelector('article[data-evidence-id="E001"]') as HTMLElement;
    expect(card).toHaveAttribute("data-cited", "true");
    expect(card.textContent).toContain("cited");
  });

  it("gives cards 'Burn and ask again' and rows 'Burn', with unique accessible names", async () => {
    const onBurn = vi.fn();
    renderBoard({ onBurn });
    const cardButton = screen.getByRole("button", { name: "Burn and ask again, evidence E001" });
    expect(cardButton).toHaveTextContent("Burn and ask again");
    const rowButton = screen.getByRole("button", { name: "Burn evidence E002" });
    expect(rowButton).toHaveTextContent(/^Burn$/);
    await userEvent.click(cardButton);
    await userEvent.click(rowButton);
    expect(onBurn.mock.calls).toEqual([["E001"], ["E002"]]);
    const names = screen.getAllByRole("button", { name: /^Burn/ }).map((b) => b.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(bundle.evidence.length);
  });

  it("lets a user burn any present item from the first screen (cards and rows)", () => {
    renderBoard();
    for (const e of bundle.evidence) expect(screen.getByRole("button", { name: burnName(e.id) })).toBeInTheDocument();
  });

  it("shows every item as a card when no cited set is given", () => {
    render(<EvidenceBoard bundle={bundle} />);
    expect(ids("article[data-evidence-id]")).toHaveLength(bundle.evidence.length);
    expect(document.querySelector(".evidence-row")).toBeNull();
  });

  it("expands a row to its full content and collapses it again, rendering text only", async () => {
    const e = bundle.evidence.find((x) => x.id === "E002")!;
    renderBoard();
    const row = document.querySelector('.evidence-row[data-evidence-id="E002"]') as HTMLElement;
    const toggle = within(row).getByRole("button", { name: /^E002/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(row.querySelector("pre")?.textContent).toBe("");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(row.querySelector("pre")?.textContent).toBe(e.content);
    await userEvent.click(toggle);
    expect(row.querySelector("pre")?.textContent).toBe("");
  });

  it("renders content containing markup as text", () => {
    const evil = { ...bundle, evidence: bundle.evidence.map((e) => (e.id === "E001" ? { ...e, content: '<script>alert(1)</script><b>x</b>' } : e)) };
    render(<EvidenceBoard bundle={evil} citedIds={new Set(["E001"])} />);
    const pre = document.querySelector('article[data-evidence-id="E001"] pre') as HTMLElement;
    expect(pre.textContent).toBe('<script>alert(1)</script><b>x</b>');
    expect(pre.querySelector("script, b")).toBeNull();
  });

  it("highlights the cited quote in the selected claim's card with a mark", () => {
    const a2 = claims.find((c) => c.id === "a2")!;
    const quote = a2.citations[0]!.quote;
    renderBoard({
      selectedClaimId: "a2",
      highlightedCitations: new Map([["E001", [quote]]]),
    });
    const card = document.querySelector('article[data-evidence-id="E001"]') as HTMLElement;
    expect(card).toHaveAttribute("data-highlighted", "true");
    expect(card.querySelector("mark")?.textContent).toBe(quote);
    expect(within(card).getByText(/cited by claim a2/)).toBeInTheDocument();
  });
});

describe("EvidenceBoard Gone section", () => {
  const burned = withoutEvidence(bundle, "E006");
  if (!burned.success) throw new Error("withoutEvidence failed");

  it("lists a burned item and the missing records as dashed rows, and removes the burned item from the live list", () => {
    render(<EvidenceBoard bundle={burned.data} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} />);
    const gone = screen.getByRole("region", { name: "Gone" });
    const graves = within(gone).getAllByRole("listitem");
    expect(graves.length).toBe(1 + bundle.missingEvidence.length);
    const e006 = document.querySelector('[data-burned-id="E006"]') as HTMLElement;
    expect(gone).toContainElement(e006);
    expect(e006).toHaveTextContent("E006");
    expect(e006).toHaveTextContent("burned by you · ask again to see what changes");
    expect(document.querySelector('[data-evidence-id="E006"]')).toBeNull();
    expect(screen.queryByRole("button", { name: burnName("E006") })).toBeNull();
    for (const m of bundle.missingEvidence) expect(gone).toHaveTextContent(m.reason);
  });

  it("does not repeat a burn record in the missing list", () => {
    render(<EvidenceBoard bundle={burned.data} original={bundle} citedIds={cited} claims={claims} />);
    expect(document.querySelectorAll("[data-burned]").length).toBe(0);
  });

  it("shows no Gone section when nothing is burned or missing", () => {
    const clean = { ...bundle, missingEvidence: [] };
    render(<EvidenceBoard bundle={clean} original={clean} citedIds={cited} />);
    expect(screen.queryByRole("region", { name: "Gone" })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("EvidenceBoard burn dissolve", () => {
  afterEach(() => clearMatchMedia());

  function burnedBundle(id: string) {
    const r = withoutEvidence(bundle, id);
    if (!r.success) throw new Error("withoutEvidence failed");
    return r.data;
  }

  function renderPair() {
    const view = render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} />);
    const burn = (id: string) =>
      view.rerender(<EvidenceBoard bundle={burnedBundle(id)} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} />);
    return { ...view, burn };
  }

  it("plays a ghost for the burned item that holds no text and is hidden from assistive technology", () => {
    const { burn } = renderPair();
    expect(screen.queryByTestId("dissolve-layer")).toBeNull();
    burn("E001");
    const layer = screen.getByTestId("dissolve-layer");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    const ghost = screen.getByTestId("dissolve-ghost");
    expect(ghost).toHaveAttribute("data-label", "E001 container status");
    expect(ghost).toHaveAttribute("inert");
    expect(layer.textContent).toBe("");
  });

  it("puts the item in the Gone section at once, while the ghost is still playing", () => {
    const { burn } = renderPair();
    burn("E006");
    expect(screen.getByTestId("dissolve-ghost")).toBeInTheDocument();
    expect(document.querySelector('[data-burned-id="E006"]')).not.toBeNull();
    expect(document.querySelector('[data-evidence-id="E006"]')).toBeNull();
    // The burned item's text is not duplicated anywhere in the DOM.
    const content = bundle.evidence.find((e) => e.id === "E006")!.content;
    expect(document.body.textContent).not.toContain(content);
  });

  it("removes the ghost after about 1100 ms", async () => {
    const { burn } = renderPair();
    const start = performance.now();
    burn("E009");
    expect(screen.getByTestId("dissolve-ghost")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("dissolve-ghost")).toBeNull(), { timeout: 3000 });
    const elapsed = performance.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(DISSOLVE_MS - 50);
    expect(elapsed).toBeLessThan(2000);
    expect(DISSOLVE_MS).toBe(1100);
  });

  describe("with fake timers", () => {
    afterEach(() => vi.useRealTimers());

    it("keeps the ghost through the 1100 ms Burn_Sequence and removes it, with its layer, by the safety timer", () => {
      vi.useFakeTimers();
      const { burn } = renderPair();
      act(() => burn("E010"));
      expect(screen.getByTestId("dissolve-ghost")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(DISSOLVE_MS - 100);
      });
      expect(screen.getByTestId("dissolve-ghost")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(DISSOLVE_SAFETY_MS - (DISSOLVE_MS - 100));
      });
      expect(screen.queryByTestId("dissolve-ghost")).toBeNull();
      expect(screen.queryByTestId("dissolve-layer")).toBeNull();
      expect(DISSOLVE_SAFETY_MS).toBeGreaterThan(DISSOLVE_MS);
    });

    it("steps the ghost through the stages at 380, 760 and 1100 ms", () => {
      vi.useFakeTimers();
      const { burn } = renderPair();
      act(() => burn("E010"));
      const stage = () => document.querySelector(".burn-fx")?.getAttribute("data-stage");
      expect(stage()).toBe("0");
      act(() => void vi.advanceTimersByTime(379));
      expect(stage()).toBe("0");
      act(() => void vi.advanceTimersByTime(1));
      expect(stage()).toBe("1");
      act(() => void vi.advanceTimersByTime(380));
      expect(stage()).toBe("2");
      act(() => void vi.advanceTimersByTime(339));
      expect(screen.getByTestId("dissolve-ghost")).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(1));
      expect(screen.queryByTestId("dissolve-ghost")).toBeNull();
    });

    it("starts no second Burn_Sequence while one runs", () => {
      vi.useFakeTimers();
      const onBurn = vi.fn();
      const view = render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={cited} claims={claims} onBurn={onBurn} />);
      const burnButtons = () => screen.getAllByRole("button", { name: /burn/i });
      act(() => void burnButtons()[0]!.click());
      expect(onBurn).toHaveBeenCalledTimes(1);
      act(() => view.rerender(<EvidenceBoard bundle={burnedBundle("E001")} original={bundle} citedIds={cited} claims={claims} onBurn={onBurn} />));
      act(() => void burnButtons()[0]!.click());
      expect(onBurn).toHaveBeenCalledTimes(1);
      act(() => void vi.advanceTimersByTime(DISSOLVE_MS));
      act(() => void burnButtons()[0]!.click());
      expect(onBurn).toHaveBeenCalledTimes(2);
    });

    it("has the Gone row at once and never delays it for the animation", () => {
      vi.useFakeTimers();
      const { burn } = renderPair();
      act(() => burn("E001"));
      expect(document.querySelector('[data-burned-id="E001"]')).not.toBeNull();
      expect(screen.getByTestId("dissolve-ghost")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(DISSOLVE_SAFETY_MS);
      });
      expect(screen.queryByTestId("dissolve-ghost")).toBeNull();
      expect(document.querySelector('[data-burned-id="E001"]')).not.toBeNull();
    });

    it("schedules no timer and plays no ghost under reduced motion", () => {
      setReducedMotion(true);
      vi.useFakeTimers();
      const { burn } = renderPair();
      const before = vi.getTimerCount();
      act(() => burn("E001"));
      expect(screen.queryByTestId("dissolve-layer")).toBeNull();
      expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
    });
  });

  it("plays no ghost under reduced motion, but still moves the item to Gone", () => {
    setReducedMotion(true);
    const { burn } = renderPair();
    expect(screen.getByLabelText("Evidence board")).toHaveAttribute("data-motion", "off");
    burn("E001");
    expect(screen.queryByTestId("dissolve-ghost")).toBeNull();
    expect(document.querySelector('[data-burned-id="E001"]')).not.toBeNull();
  });

  it("plays no ghost when nothing is burned", () => {
    const { rerender } = renderPair();
    rerender(<EvidenceBoard bundle={bundle} original={bundle} citedIds={cited} claims={claims} onBurn={vi.fn()} />);
    expect(screen.queryByTestId("dissolve-ghost")).toBeNull();
  });
});

describe("EvidenceBoard filter", () => {
  it("shows only cards for Cited, only Gone for Missing, and everything for All", async () => {
    renderBoard();
    await userEvent.click(screen.getByRole("button", { name: /^Cited/ }));
    expect(document.querySelectorAll("article[data-evidence-id]").length).toBe(4);
    expect(document.querySelector(".evidence-row")).toBeNull();
    expect(screen.queryByRole("region", { name: "Gone" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /^Missing/ }));
    expect(document.querySelector("article[data-evidence-id]")).toBeNull();
    expect(document.querySelector(".evidence-row")).toBeNull();
    expect(screen.getByRole("region", { name: "Gone" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(document.querySelectorAll("[data-evidence-id]").length).toBe(bundle.evidence.length);
    expect(screen.getByRole("region", { name: "Gone" })).toBeInTheDocument();
  });

  it("says why when a filter shows nothing", async () => {
    const clean = { ...bundle, missingEvidence: [] };
    render(<EvidenceBoard bundle={clean} original={clean} citedIds={new Set()} />);
    await userEvent.click(screen.getByRole("button", { name: /^Cited/ }));
    expect(screen.getByText(NO_CITED_TEXT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Missing/ }));
    expect(screen.getByText(NOTHING_MISSING_TEXT)).toBeInTheDocument();
  });

  it("counts items in the accessible names", () => {
    renderBoard();
    expect(screen.getByRole("button", { name: `All ${bundle.evidence.length + bundle.missingEvidence.length}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cited 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Missing ${bundle.missingEvidence.length}` })).toBeInTheDocument();
  });
});

describe("EvidenceBoard audit additions", () => {
  const longContent = `${"a".repeat(PREVIEW_CHARS + 100)} the-needle-quote tail`;
  const longBundle = {
    ...bundle,
    evidence: bundle.evidence.map((e) => (e.id === "E001" ? { ...e, content: longContent } : e)),
  };

  it("starts on All, with the other two filters not pressed", () => {
    renderBoard();
    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Cited/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /^Missing/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the evidence heading and the filter group in the board", () => {
    renderBoard();
    expect(screen.getByRole("heading", { name: "Evidence" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filter" })).toBeInTheDocument();
  });

  it("sets id and data-evidence-id on every live card and row", () => {
    renderBoard();
    for (const e of bundle.evidence) {
      const el = document.getElementById(`evidence-${e.id}`);
      expect(el).not.toBeNull();
      expect(el).toHaveAttribute("data-evidence-id", e.id);
    }
  });

  it("expands a truncated card with 'Show full content' and collapses with 'Show less'", async () => {
    render(<EvidenceBoard bundle={longBundle} citedIds={new Set(["E001"])} />);
    const card = document.querySelector('article[data-evidence-id="E001"]') as HTMLElement;
    const pre = card.querySelector("pre") as HTMLElement;
    expect(pre.textContent).toBe(longContent.slice(0, PREVIEW_CHARS));
    await userEvent.click(within(card).getByRole("button", { name: "Show full content" }));
    expect(pre.textContent).toBe(longContent);
    await userEvent.click(within(card).getByRole("button", { name: "Show less" }));
    expect(pre.textContent).toBe(longContent.slice(0, PREVIEW_CHARS));
  });

  it("expands a card on its own when the cited quote lies beyond the preview", () => {
    render(
      <EvidenceBoard
        bundle={longBundle}
        citedIds={new Set(["E001"])}
        selectedClaimId="a1"
        highlightedCitations={new Map([["E001", ["the-needle-quote"]]])}
      />,
    );
    const card = document.querySelector('article[data-evidence-id="E001"]') as HTMLElement;
    expect(card.querySelector("mark")?.textContent).toBe("the-needle-quote");
    expect(within(card).getByRole("button", { name: "Show less" })).toBeInTheDocument();
  });

  it("lists burned items in ID order, each with its kind and the burn text, and missing records with kind and reason", () => {
    const first = withoutEvidence(bundle, "E009");
    if (!first.success) throw new Error("withoutEvidence failed");
    const second = withoutEvidence(first.data, "E002");
    if (!second.success) throw new Error("withoutEvidence failed");
    render(<EvidenceBoard bundle={second.data} original={bundle} citedIds={cited} claims={claims} />);
    const gone = screen.getByRole("region", { name: "Gone" });
    expect(screen.getByRole("heading", { name: /^Gone \d+$/ })).toBeInTheDocument();
    const items = within(gone).getAllByRole("listitem");
    expect(items[0]).toHaveAttribute("data-burned-id", "E002");
    expect(items[1]).toHaveAttribute("data-burned-id", "E009");
    expect(items[0]).toHaveTextContent("burned by you · ask again to see what changes");
    const missingRows = items.slice(2);
    expect(missingRows).toHaveLength(bundle.missingEvidence.length);
    bundle.missingEvidence.forEach((m, i) => {
      expect(missingRows[i]).toHaveTextContent(m.kind);
      expect(missingRows[i]).toHaveTextContent(m.reason);
    });
  });

  it("keeps burned rows visible under the Missing filter and hides them under Cited", async () => {
    const burned = withoutEvidence(bundle, "E002");
    if (!burned.success) throw new Error("withoutEvidence failed");
    render(<EvidenceBoard bundle={burned.data} original={bundle} citedIds={cited} claims={claims} />);
    await userEvent.click(screen.getByRole("button", { name: /^Missing/ }));
    expect(document.querySelector('[data-burned-id="E002"]')).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Cited/ }));
    expect(document.querySelector('[data-burned-id="E002"]')).toBeNull();
  });

  it("counts burned items under Missing and removes them from All's live part", () => {
    const burned = withoutEvidence(bundle, "E002");
    if (!burned.success) throw new Error("withoutEvidence failed");
    render(<EvidenceBoard bundle={burned.data} original={bundle} citedIds={cited} claims={claims} />);
    const total = bundle.evidence.length + bundle.missingEvidence.length;
    expect(screen.getByRole("button", { name: `All ${total}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Missing ${bundle.missingEvidence.length + 1}` })).toBeInTheDocument();
  });
});
