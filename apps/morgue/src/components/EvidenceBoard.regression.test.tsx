import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { citedIdSet, citedQuotesFor } from "../domain/claimSource.js";
import { evidenceSummary } from "../domain/evidenceSummary.js";
import { excerptFor } from "../domain/excerpt.js";
import { capturedBundles, publicAnswer, publicAnswerIndex } from "../testing/fixtures.js";
import { EvidenceBoard } from "./EvidenceBoard.js";

afterEach(cleanup);

const bundles = capturedBundles();
const index = publicAnswerIndex();

describe("EvidenceBoard regressions", () => {
  it("shows an excerpt and a 'Show full content' button on cited cards whose content is longer than the excerpt (Req 18.4)", async () => {
    let checked = 0;
    for (const bundle of bundles) {
      const entry = index.find((e) => e.bundleId === bundle.bundleId && e.removedEvidenceId === null);
      if (!entry) continue;
      const claims = publicAnswer(entry.file).answer.claims;
      const { unmount } = render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={citedIdSet(claims)} claims={claims} />);
      for (const item of bundle.evidence) {
        const quotes = citedQuotesFor(claims, item.id);
        if (quotes.length === 0) continue;
        const excerpt = excerptFor(item.content, quotes);
        if (!excerpt?.trimmed) continue;
        const card = document.querySelector(`article[data-evidence-id="${item.id}"]`) as HTMLElement;
        const pre = card.querySelector("pre") as HTMLElement;
        expect(pre).toHaveAttribute("data-excerpt", "true");
        expect(pre.textContent).toBe(excerpt.text);
        expect(pre.textContent!.length).toBeLessThan(item.content.length);
        const button = within(card).getByRole("button", { name: "Show full content" });
        expect(button).toHaveAttribute("aria-expanded", "false");
        checked++;
      }
      unmount();
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("expands an excerpt card to its full content", async () => {
    for (const bundle of bundles) {
      const entry = index.find((e) => e.bundleId === bundle.bundleId && e.removedEvidenceId === null);
      if (!entry) continue;
      const claims = publicAnswer(entry.file).answer.claims;
      for (const item of bundle.evidence) {
        const quotes = citedQuotesFor(claims, item.id);
        if (!excerptFor(item.content, quotes)?.trimmed) continue;
        render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={citedIdSet(claims)} claims={claims} />);
        const card = document.querySelector(`article[data-evidence-id="${item.id}"]`) as HTMLElement;
        await userEvent.click(within(card).getByRole("button", { name: "Show full content" }));
        expect(card.querySelector("pre")!.textContent).toBe(item.content);
        expect(within(card).getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
        return;
      }
    }
    throw new Error("no fixture card with an excerpt");
  });

  it("shows compact rows with a readable summary and never a lone '{' on every fixture bundle (Req 18.5)", () => {
    expect(bundles.length).toBeGreaterThan(0);
    let rowCount = 0;
    for (const bundle of bundles) {
      const { unmount } = render(<EvidenceBoard bundle={bundle} original={bundle} citedIds={new Set()} claims={[]} />);
      const rows = Array.from(document.querySelectorAll<HTMLElement>(".evidence-row"));
      expect(rows.map((r) => r.dataset["evidenceId"])).toHaveLength(bundle.evidence.length);
      for (const row of rows) {
        const summary = row.querySelector(".evidence-row__summary")!.textContent!.trim();
        expect(summary.length).toBeGreaterThan(1);
        expect(summary).not.toBe("{");
        expect(summary).not.toBe("[");
        expect(summary).toBe(evidenceSummary(bundle.evidence.find((e) => e.id === row.dataset["evidenceId"])!));
        rowCount++;
      }
      unmount();
    }
    expect(rowCount).toBeGreaterThan(0);
    expect(screen.queryByText("{")).toBeNull();
  });
});
