import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { EvidenceBundle } from "@spectral/schema";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { pickGrimstone } from "../domain/caseStats.js";
import { burn, initChallenge } from "../domain/challenge.js";
import { classifySafely, drawerSort } from "../domain/liveVerdict.js";
import { burnedVerdictLevel, formatTeaserLine, teaserLines } from "../domain/teaserLines.js";
import { verdictClaim } from "../domain/verdictClaim.js";
import { capturedBundles, publicAnswer, publicAnswerIndex, publicLoader } from "../testing/fixtures.js";
import { PreviewCard } from "./PreviewCard.js";

afterEach(cleanup);

const GRIMSTONE_PREFIX = "dd7bede6";

function renderCard(bundle: EvidenceBundle | null, index: number | undefined, loader: DataLoader = publicLoader()) {
  return render(
    <DataContext.Provider value={{ bundles: [], rejected: [], answerIndex: publicAnswerIndex(), loader }}>
      <PreviewCard bundle={bundle} index={index} />
    </DataContext.Provider>,
  );
}

function featured() {
  const sorted = [...capturedBundles()].sort(drawerSort);
  const bundle = pickGrimstone(sorted)!;
  return { bundle, index: sorted.indexOf(bundle) };
}

/** The expected teaser texts, computed straight from `public/data/index.json` without `teaserLines`. */
function expectedTeaserTexts(bundleId: string): string[] {
  const entries = publicAnswerIndex().filter((e) => e.bundleId === bundleId);
  const full = entries.find((e) => e.removedEvidenceId === null)!;
  return entries
    .filter((e) => e.removedEvidenceId !== null && (e.verdict !== full.verdict || e.removedEvidenceId === "E007"))
    .map((e) => {
      // The level is the classifier's, for the burned bundle: the same source as the verdict tile.
      const source = capturedBundles().find((b) => b.bundleId === bundleId)!;
      const findings = classifySafely(burn(initChallenge(source), e.removedEvidenceId!).workingBundle);
      const level = verdictClaim(findings.verdict, findings.claims)?.level;
      return `Burn ${e.removedEvidenceId} → ${e.verdict}${level ? ` · ${level}` : ""}`;
    });
}

describe("PreviewCard", () => {
  it("features the dd7bede6 bundle under the heading DRAWER 005, derived from its position", async () => {
    const { bundle, index } = featured();
    expect(bundle.bundleId.startsWith(GRIMSTONE_PREFIX)).toBe(true);
    renderCard(bundle, index);
    const card = await screen.findByRole("article", { name: "Sample case preview" });
    expect(card).toHaveTextContent(`DRAWER ${String(index + 1).padStart(3, "0")}`);
    expect(card).toHaveTextContent("DRAWER 005");
    expect(card).toHaveTextContent(bundle.namespace);
  });

  it("shows the mini board, the paper answer card and the verdict word from the Answer_Index", async () => {
    const { bundle, index } = featured();
    const { container } = renderCard(bundle, index);
    const full = publicAnswerIndex().find((e) => e.bundleId === bundle.bundleId && e.removedEvidenceId === null)!;
    await waitFor(() => expect(container.querySelector(".preview__paper")).not.toBeNull());
    const board = container.querySelector(".preview__board");
    expect(board).not.toBeNull();
    expect(board?.tagName.toLowerCase()).toBe("svg");
    expect(container.querySelector(".preview__verdict")).toHaveTextContent(full.verdict);
    const paper = container.querySelector<HTMLElement>(".preview__paper")!;
    expect(paper).toHaveTextContent(bundle.pod.name);
    expect(paper).toHaveTextContent(publicAnswer(full.file).answer.question);
    expect(container.querySelector(".preview__level")).not.toBeNull();
  });

  it("renders every teaser line with formatTeaserLine, in the order teaserLines returns them", async () => {
    const { bundle, index } = featured();
    renderCard(bundle, index);
    const list = await screen.findByRole("list", { name: "Teaser lines" });
    const expected = teaserLines(publicAnswerIndex(), bundle.bundleId, publicAnswer, "E007", (id) =>
      burnedVerdictLevel(bundle, id),
    ).map(formatTeaserLine);
    expect(expected.length).toBeGreaterThan(0);
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(expected);
  });

  it("teaser lines match public/data/index.json for dd7bede6: changed verdicts plus E007", async () => {
    const { bundle, index } = featured();
    renderCard(bundle, index);
    const list = await screen.findByRole("list", { name: "Teaser lines" });
    const texts = within(list)
      .getAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    const expected = expectedTeaserTexts(bundle.bundleId);
    expect(texts).toHaveLength(expected.length);
    expect(texts).toEqual(expected);
    // The full variant is OOM; burning E001 changes the verdict, and E007 is always listed.
    expect(texts.some((t) => t.startsWith("Burn E001 → ROLLOUT"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Burn E007 → OOM"))).toBe(true);
    // Level suffix (Req 4.6) appears on every line whose answer is not silent.
    expect(texts.some((t) => /^Burn E001 → ROLLOUT · (confirmed|probable|hypothesis)$/.test(t))).toBe(true);
    // Variants that kept the verdict are not teased, except E007.
    expect(texts.some((t) => t.startsWith("Burn E006"))).toBe(false);
  });

  it("says so when there is no case", () => {
    renderCard(null, undefined);
    expect(screen.getByText("No case loaded")).toBeInTheDocument();
    expect(screen.getByText("The spirits could not compute a sample for this case.")).toBeInTheDocument();
  });

  it("says so when the answers cannot be loaded", async () => {
    const { bundle, index } = featured();
    const failing: DataLoader = {
      ...publicLoader(),
      loadAnswer: async (file) => ({ ok: false, file, issues: ["gone"] }),
    };
    renderCard(bundle, index, failing);
    expect(await screen.findByText("The spirits could not compute a sample for this case.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Teaser lines" })).toBeNull();
  });
});
