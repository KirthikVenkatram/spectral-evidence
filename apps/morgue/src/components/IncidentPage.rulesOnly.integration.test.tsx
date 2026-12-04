import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnswerIndex, EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { burnName } from "../testing/burn.js";
import { bundleByPod, publicAnswer, publicAnswerIndex } from "../testing/fixtures.js";
import { clearMatchMedia } from "../testing/motion.js";
import { askButton } from "../testing/renderIncident.js";
import { IncidentPage } from "./IncidentPage.js";

// Requirements 11.1, 11.4, 11.5, 12.12, 18.9. Runs over the real files in public/data for dd7bede6.
const GRIMSTONE = () => bundleByPod("payments-worker-744897fb67-rqszf");
const WITHOUT_E001 = "dd7bede6-0750-4f8e-a084-adda0482ef0c.16f35157ce0e.without-E001.json";
const RULES_ONLY_TEXT = "no AI answer for this burn state";

function renderPage(bundle: EvidenceBundle, index: AnswerIndex, loadAnswer: DataLoader["loadAnswer"]) {
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: index }),
    loadAnswer,
  };
  return render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: index, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
}

const publicLoadAnswer = () =>
  vi.fn<DataLoader["loadAnswer"]>(async (file) => ({ ok: true, value: publicAnswer(file) }));

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});
afterEach(cleanup);

describe("dd7bede6 over public/data", () => {
  it("burning E001 gives verdict ROLLOUT and loads the without-E001 answer", async () => {
    const load = publicLoadAnswer();
    renderPage(GRIMSTONE(), publicAnswerIndex(), load);
    await screen.findByRole("region", { name: /spirits answer/i });
    await userEvent.click(screen.getByRole("button", { name: burnName("E001") }));
    await waitFor(() => expect(screen.getByTestId("verdict-tile")).toHaveTextContent("ROLLOUT"), { timeout: 4000 });
    await waitFor(() => expect(load).toHaveBeenCalledWith(WITHOUT_E001));
    const region = await screen.findByRole("region", { name: /spirits answer/i });
    expect(region).not.toHaveTextContent("Rules only");
    expect(region).not.toHaveTextContent(RULES_ONLY_TEXT);
  });

  it("burning an id with no precomputed file shows the Rules_Only_State", async () => {
    const load = publicLoadAnswer();
    const index = publicAnswerIndex();
    expect(index.some((e) => e.bundleId.startsWith("dd7bede6") && e.removedEvidenceId === "E002")).toBe(false);
    renderPage(GRIMSTONE(), index, load);
    await screen.findByRole("region", { name: /spirits answer/i });
    await userEvent.click(screen.getByRole("button", { name: burnName("E002") }));
    const region = await screen.findByRole("region", { name: /spirits answer/i }, { timeout: 4000 });
    await waitFor(() => expect(region).toHaveTextContent(RULES_ONLY_TEXT));
    expect(region).toHaveTextContent("Rules only");
    // Only the pre-burn answer is loaded for the diff, never a without-E002 variant.
    expect(load.mock.calls.every(([f]) => !f.includes("without-"))).toBe(true);
  });

  it("a non-first question chip shows the Rules_Only_State", async () => {
    const bundle = GRIMSTONE();
    const other = "Which node was the pod scheduled on?";
    const index: AnswerIndex = [
      ...publicAnswerIndex(),
      {
        file: "synthetic-no-answer.json",
        bundleId: bundle.bundleId,
        question: other,
        removedEvidenceId: null,
        verdict: "OOM",
        silent: false,
      },
    ];
    const load = vi.fn<DataLoader["loadAnswer"]>(async (file) =>
      file === "synthetic-no-answer.json"
        ? { ok: false, file, issues: ["no precomputed answer"] }
        : { ok: true, value: publicAnswer(file) },
    );
    renderPage(bundle, index, load);
    await userEvent.click(screen.getByTestId("question-1"));
    await userEvent.click(askButton());
    const region = await screen.findByRole("region", { name: /spirits answer/i });
    await waitFor(() => expect(region).toHaveTextContent(RULES_ONLY_TEXT));
    expect(region).toHaveTextContent("Rules only");
  });
});
