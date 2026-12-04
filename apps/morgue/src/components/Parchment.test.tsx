import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Claim } from "@spectral/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Parchment } from "./Parchment.js";
import type { AnswerView } from "./answerView.js";

afterEach(cleanup);

function claim(id: string, level: string, text = `Text of ${id}`, ids: string[] = ["E001"]): Claim {
  return {
    id,
    text,
    level,
    citations: ids.map((evidenceId) => ({ evidenceId, quote: `quote ${evidenceId}` })),
  } as unknown as Claim;
}

function view(overrides: Partial<AnswerView> = {}): AnswerView {
  return {
    verdict: "OOMKilled",
    claims: [claim("C1", "confirmed"), claim("C2", "probable")],
    cannotEstablish: ["previous logs"],
    silent: false,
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
    rulesOnly: false,
    ...overrides,
  };
}

describe("Parchment", () => {
  it.each(["confirmed", "probable", "hypothesis"] as const)("renders a %s pill with its level class", (level) => {
    const { container } = render(<Parchment answer={view({ claims: [claim("C1", level)] })} />);
    const pill = container.querySelector(`.level-badge--${level}`);
    expect(pill?.textContent).toBe(level);
    expect(container.querySelectorAll(".level-badge")).toHaveLength(1);
  });

  it("puts the first claim in the answer card with a meter and the rest under Supporting facts", () => {
    const { container } = render(<Parchment answer={view()} />);
    expect(container.querySelector(".answer-card [data-claim-id='C1']")).toBeTruthy();
    expect(screen.getByTestId("certainty-meter").getAttribute("data-level")).toBe("confirmed");
    expect(screen.getByRole("heading", { name: "Supporting facts" })).toBeTruthy();
    expect(container.querySelector(".supporting [data-claim-id='C2']")).toBeTruthy();
  });

  it("never words a hypothesis as confirmed or established", () => {
    const { container } = render(
      <Parchment answer={view({ claims: [claim("C1", "hypothesis", "The image may be missing")] })} />,
    );
    const row = container.querySelector("[data-claim-id='C1']") as HTMLElement;
    expect(row.textContent).toContain("hypothesis");
    expect(row.textContent?.toLowerCase()).not.toMatch(/confirmed|established/);
    expect(screen.getByRole("img", { name: "Certainty: hypothesis" })).toBeTruthy();
    const meter = screen.getByTestId("certainty-meter");
    expect(meter.getAttribute("data-filled")).toBe("1");
  });

  it("renders the silent answer with no claims, meter or chips", () => {
    const { container } = render(<Parchment answer={view({ silent: true, claims: [], cannotEstablish: [] })} />);
    expect(screen.getByText("THE SPIRITS ARE SILENT")).toBeTruthy();
    expect(container.querySelector(".claim-row")).toBeNull();
    expect(screen.queryByTestId("certainty-meter")).toBeNull();
    expect(screen.getByText("The spirits cannot see: nothing recorded as missing")).toBeTruthy();
    expect(screen.getByText("pre-computed")).toBeTruthy();
  });

  it("lists cannotEstablish entries", () => {
    render(<Parchment answer={view({ cannotEstablish: ["previous logs", "node events"] })} />);
    expect(screen.getByRole("heading", { name: "The spirits can't see" })).toBeTruthy();
    expect(screen.getByText("node events")).toBeTruthy();
  });

  it("renders live chips with quotes on the headline and calls onCitationActivate", () => {
    const onCite = vi.fn();
    render(<Parchment answer={view()} onCitationActivate={onCite} />);
    const chips = screen.getAllByRole("button", { name: /E001/ });
    expect(chips[0]!.textContent).toContain("\u201Cquote E001\u201D");
    fireEvent.click(chips[0]!);
    expect(onCite).toHaveBeenCalledWith("E001");
  });

  it("renders burned chips as text without a button", () => {
    const answer = view({ claims: [claim("C1", "confirmed", "Headline", ["E001", "E002"])] });
    render(<Parchment answer={answer} presentEvidenceIds={new Set(["E001"])} />);
    expect(screen.getByText("E002 burned").closest("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /E002/ })).toBeNull();
    expect(screen.getByRole("button", { name: /E001/ })).toBeTruthy();
  });

  it("marks the selected claim and reports selection", () => {
    const onSelect = vi.fn();
    const { container } = render(<Parchment answer={view()} selectedClaimId="C2" onSelectClaim={onSelect} />);
    expect(container.querySelector("[data-claim-id='C2']")?.className).toContain("claim-row--selected");
    expect(container.querySelector("[data-claim-id='C1']")?.className).not.toContain("claim-row--selected");
    const pressed = screen
      .getAllByRole("button", { pressed: true })
      .filter((b) => !b.classList.contains("threads-toggle"));
    expect(pressed).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Text of C1/ }));
    expect(onSelect).toHaveBeenCalledWith("C1");
  });

  it("shows the rules-only label and classifier provenance for a classifier answer", () => {
    render(<Parchment answer={view({ rulesOnly: true, provenance: null })} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Rules only");
    expect(screen.getByText("no AI answer for this burn state")).toBeTruthy();
    expect(screen.queryByText("pre-computed")).toBeNull();
  });

  it("shows the visible heading and a paper answer card with no rules-only tag (10.1, 10.3)", () => {
    const { container } = render(<Parchment answer={view()} />);
    const h = screen.getByRole("heading", { level: 2, name: "The spirits answer" });
    expect(h.className).toContain("parchment__heading");
    expect(h.className).not.toContain("visually-hidden");
    expect(container.querySelector(".answer-card > .answer-card__inner.paper")).toBeTruthy();
    expect(container.querySelector(".parchment__rules-only")).toBeNull();
  });

  it("renders the Threads_Toggle 'Answer · C1' with aria-pressed and calls onToggleThreads (10.4, 13.1)", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<Parchment answer={view()} threadsOn onToggleThreads={onToggle} />);
    const toggle = screen.getByRole("button", { name: "Answer · C1" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<Parchment answer={view()} threadsOn={false} onToggleThreads={onToggle} />);
    expect(screen.getByRole("button", { name: "Answer · C1" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("shows no Threads_Toggle on the silent answer", () => {
    render(<Parchment answer={view({ silent: true, claims: [], cannotEstablish: [] })} />);
    expect(screen.queryByRole("button", { name: /Answer ·/ })).toBeNull();
  });

  it("shows model provenance and no rules-only label for a pre-computed answer", () => {
    render(<Parchment answer={view()} />);
    expect(screen.queryByText("Rules only")).toBeNull();
    expect(screen.getByText("synthetic-model")).toBeTruthy();
    expect(screen.getByText("quotes verified verbatim")).toBeTruthy();
    expect(screen.getByText("certainty capped by rules")).toBeTruthy();
    expect(screen.queryByText("llm.example.test")).toBeNull();
  });
});
