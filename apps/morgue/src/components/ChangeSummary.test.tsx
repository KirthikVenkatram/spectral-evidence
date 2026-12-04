import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Claim } from "@spectral/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { diffAnswers } from "../domain/changeSummary.js";
import { ChangeSummary } from "./ChangeSummary.js";

/** Validates: Requirements 12.4, 12.9, 12.10, 12.11, 18.2 */

afterEach(cleanup);

const FINDING_IDS = ["oom", "probe", "image", "rollout", "node-memory", "deleted"];

const claim = (id: string, level: Claim["level"]): Claim => ({
  id,
  text: `finding ${id}`,
  level,
  citations: [{ evidenceId: "E001", quote: "q" }],
});

describe("ChangeSummary markup", () => {
  it("shows the title, ember burned tag, arrow rows and the next-action line", () => {
    render(
      <ChangeSummary
        lines={[
          { kind: "claim", text: "oom: confirmed -> gone" },
          { kind: "verdict", text: "verdict: OOM -> ROLLOUT" },
        ]}
        burnedIds={["E001"]}
      />,
    );
    expect(screen.getByRole("heading", { name: "What changed" })).toBeInTheDocument();
    expect(screen.getByText("E001 burned")).toHaveClass("change-summary__tag");
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("oom: confirmed → gone");
    expect(rows[1]).toHaveTextContent("verdict: OOM → ROLLOUT");
    expect(screen.getByTestId("change-summary-next")).toHaveTextContent(
      "Burn another card, ask a different question, or Restore all",
    );
  });

  it("shows 'verdict: A (unchanged)' when the verdict did not change", () => {
    render(<ChangeSummary lines={[{ kind: "claim", text: "restarts: collected -> gone" }]} verdict="OOM" />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("restarts: collected → gone");
    expect(rows[1]).toHaveTextContent("verdict: OOM (unchanged)");
  });

  it("does not show the unchanged row when the verdict changed", () => {
    render(<ChangeSummary lines={[{ kind: "verdict", text: "verdict: OOM -> UNKNOWN" }]} verdict="UNKNOWN" />);
    expect(screen.queryByText(/unchanged/)).not.toBeInTheDocument();
  });

  it("makes 'Restore all' a link that calls onRestoreAll", async () => {
    const onRestoreAll = vi.fn();
    render(<ChangeSummary lines={[]} onRestoreAll={onRestoreAll} />);
    await userEvent.click(screen.getByRole("link", { name: "Restore all" }));
    expect(onRestoreAll).toHaveBeenCalledTimes(1);
  });
});

describe("ChangeSummary diff source (Requirement 18.2)", () => {
  it("diffs classifier finding ids and the verdict, not LLM claim ids", () => {
    const before = {
      verdict: "OOM",
      claims: FINDING_IDS.map((id) => claim(id, "confirmed")),
      cannotEstablish: [],
    };
    const after = { verdict: "UNKNOWN", claims: [], cannotEstablish: [] };
    // LLM claim ids (C1, C2) are numbered per answer and never passed to the diff.
    const lines = diffAnswers(before, after);
    render(<ChangeSummary lines={lines} />);
    const summary = screen.getByTestId("change-summary");
    for (const id of FINDING_IDS) expect(summary).toHaveTextContent(`${id}: confirmed → gone`);
    expect(summary).toHaveTextContent("verdict: OOM → UNKNOWN");
    expect(summary).not.toHaveTextContent(/\bC\d+:/);
  });
});

describe("ChangeSummary wording", () => {
  it("says 'burned by you', never 'Evidence Challenge'", () => {
    render(<ChangeSummary lines={[{ kind: "cannotEstablish", text: "events: removed in Evidence Challenge" }]} />);
    const summary = screen.getByTestId("change-summary");
    expect(summary).toHaveTextContent("events: burned by you");
    expect(summary.textContent).not.toMatch(/Evidence Challenge/);
  });
});
