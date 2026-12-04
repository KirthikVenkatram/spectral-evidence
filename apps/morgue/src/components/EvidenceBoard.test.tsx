import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { REMOVED_REASON, type EvidenceBundle } from "@spectral/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { burnName } from "../testing/burn.js";
import { EvidenceBoard } from "./EvidenceBoard.js";
import { PREVIEW_CHARS } from "./EvidenceCard.js";

afterEach(cleanup);

const TAIL = "TAIL-MARKER-END";
const LONG = "x".repeat(PREVIEW_CHARS + 50) + TAIL;

function makeBundle(
  evidence: Array<{ id: string; content: string; kind?: string }>,
  missingEvidence: Array<{ kind: string; reason: string }> = [],
): EvidenceBundle {
  return {
    evidence: evidence.map((e) => ({
      id: e.id,
      kind: e.kind ?? "pod-spec",
      capturedAt: "2026-01-01T00:00:00.000Z",
      content: e.content,
    })),
    missingEvidence,
  } as unknown as EvidenceBundle;
}

describe("EvidenceBoard expand/collapse (Req 6.3)", () => {
  it("truncates long content and toggles with Show full content / Show less", async () => {
    const user = userEvent.setup();
    render(<EvidenceBoard bundle={makeBundle([{ id: "E001", content: LONG }])} />);
    const pre = () => document.querySelector("pre.evidence-card-content") as HTMLElement;

    expect(pre().textContent).not.toContain(TAIL);
    await user.click(screen.getByRole("button", { name: "Show full content" }));
    expect(pre().textContent).toBe(LONG);

    await user.click(screen.getByRole("button", { name: "Show less" }));
    expect(pre().textContent).not.toContain(TAIL);
    expect(screen.getByRole("button", { name: "Show full content" })).toBeTruthy();
  });

  it("shows no toggle for short content", () => {
    render(<EvidenceBoard bundle={makeBundle([{ id: "E001", content: "short" }])} />);
    expect(screen.queryByRole("button", { name: "Show full content" })).toBeNull();
  });
});

describe("EvidenceBoard ordering (Req 6.6)", () => {
  it("renders cards sorted by evidence ID ascending", () => {
    const bundle = makeBundle([
      { id: "E010", content: "c" },
      { id: "E002", content: "b" },
      { id: "E001", content: "a" },
    ]);
    const { container } = render(<EvidenceBoard bundle={bundle} />);
    const ids = [...container.querySelectorAll("[data-evidence-id]")].map((n) => (n as HTMLElement).dataset["evidenceId"]);
    expect(ids).toEqual(["E001", "E002", "E010"]);
  });
});

describe("EvidenceBoard missing evidence (Req 6.4, 6.7)", () => {
  it("renders one Empty_Grave per record with kind and reason", () => {
    const bundle = makeBundle(
      [{ id: "E001", content: "a" }],
      [
        { kind: "previous-logs", reason: "container never restarted" },
        { kind: "events", reason: "events expired" },
      ],
    );
    render(<EvidenceBoard bundle={bundle} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain("previous-logs");
    expect(items[0]!.textContent).toContain("container never restarted");
    expect(items[1]!.textContent).toContain("events");
    expect(items[1]!.textContent).toContain("events expired");
  });

  it("shows 'burned by you · ask again to see what changes' for REMOVED_REASON", () => {
    const bundle = makeBundle([], [{ kind: "events", reason: REMOVED_REASON }]);
    render(<EvidenceBoard bundle={bundle} />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("burned by you · ask again to see what changes");
    expect(item.textContent).not.toContain(REMOVED_REASON);
  });

  it("omits the missing-evidence list when there are no records", () => {
    render(<EvidenceBoard bundle={makeBundle([{ id: "E001", content: "a" }])} />);
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("EvidenceBoard Burn button", () => {
  it("is absent when onBurn is not given", () => {
    render(<EvidenceBoard bundle={makeBundle([{ id: "E001", content: "a" }])} />);
    expect(screen.queryByRole("button", { name: /burn evidence/i })).toBeNull();
  });

  it("is present with an accessible name and calls onBurn with the ID", async () => {
    const user = userEvent.setup();
    const onBurn = vi.fn();
    render(
      <EvidenceBoard
        bundle={makeBundle([
          { id: "E001", content: "a" },
          { id: "E002", content: "b" },
        ])}
        onBurn={onBurn}
      />,
    );
    await user.click(screen.getByRole("button", { name: burnName("E002") }));
    expect(screen.getByRole("button", { name: burnName("E001") })).toBeTruthy();
    expect(onBurn).toHaveBeenCalledExactlyOnceWith("E002");
  });
});
