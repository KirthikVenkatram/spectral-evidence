import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import { LocalModeContext } from "../data/LocalModeContext.js";
import type { DataLoader } from "../data/loader.js";
import { GENERIC_QUESTIONS } from "../domain/genericQuestions.js";
import { burnName } from "../testing/burn.js";
import { bundleByPod, publicAnswer, publicAnswerIndex } from "../testing/fixtures.js";
import { clearMatchMedia } from "../testing/motion.js";
import { askButton } from "../testing/renderIncident.js";
import { IncidentPage } from "./IncidentPage.js";
import { LocalIncident } from "./LocalIncident.js";
import { CLASSIFIER_PROVENANCE_TEXT, LOCAL_PROVENANCE_TEXT } from "./ProvenanceFooter.js";

const GRIMSTONE = () => bundleByPod("payments-worker-744897fb67-rqszf");
const verdictWord = () => within(screen.getByTestId("verdict-tile")).getByText(/^[A-Z_]+$/);

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});
afterEach(cleanup);

/** A loader over the real public answers that records every call. */
function spyLoader() {
  const loadAnswer = vi.fn<DataLoader["loadAnswer"]>(async (file) => ({ ok: true, value: publicAnswer(file) }));
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: [], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: publicAnswerIndex() }),
    loadAnswer,
  };
  return { loader, loadAnswer };
}

function renderLocal(bundle: EvidenceBundle, loader: DataLoader) {
  return render(
    <DataContext.Provider value={{ bundles: [], rejected: [], answerIndex: publicAnswerIndex(), loader }}>
      <LocalModeContext.Provider value={true}>
        <IncidentPage bundle={bundle} />
      </LocalModeContext.Provider>
    </DataContext.Provider>,
  );
}

describe("local mode never fetches a precomputed answer", () => {
  it("not even when the bundle id matches a built-in bundle (grimstone fixture)", async () => {
    const { loader, loadAnswer } = spyLoader();
    renderLocal(GRIMSTONE(), loader);
    // The fixture id has built-in answer files for zero burns and for E001.
    expect(publicAnswerIndex().some((e) => e.bundleId === GRIMSTONE().bundleId && e.removedEvidenceId === "E001")).toBe(true);

    await userEvent.click(askButton());
    await screen.findByRole("region", { name: /spirits answer/i });
    await userEvent.click(screen.getByRole("button", { name: burnName("E001") }));
    await waitFor(() => expect(verdictWord()).toHaveTextContent("ROLLOUT"));
    await userEvent.click(askButton());

    expect(loadAnswer).not.toHaveBeenCalled();
    const footers = document.querySelectorAll(".provenance-footer");
    expect(footers).toHaveLength(1);
    expect(footers[0]).toHaveTextContent(LOCAL_PROVENANCE_TEXT);
    expect(footers[0]).not.toHaveTextContent(/pre-computed|model/);
  });

  it("still fetches for the same bundle outside local mode (control)", async () => {
    const { loader, loadAnswer } = spyLoader();
    render(
      <DataContext.Provider value={{ bundles: [], rejected: [], answerIndex: publicAnswerIndex(), loader }}>
        <IncidentPage bundle={GRIMSTONE()} />
      </DataContext.Provider>,
    );
    await userEvent.click(askButton());
    await waitFor(() => expect(loadAnswer).toHaveBeenCalled());
    expect(screen.queryByText(LOCAL_PROVENANCE_TEXT)).toBeNull();
  });
});

describe("LocalIncident view", () => {
  function renderView(bundle: EvidenceBundle) {
    const { loader, loadAnswer } = spyLoader();
    render(
      <DataContext.Provider value={{ bundles: [], rejected: [], answerIndex: publicAnswerIndex(), loader }}>
        <LocalIncident bundle={bundle} />
      </DataContext.Provider>,
    );
    return loadAnswer;
  }

  it("shows the classifier verdict and the Rules only answer on load, without a click", async () => {
    renderView(GRIMSTONE());
    expect(verdictWord()).toHaveTextContent("OOM");
    expect(screen.getByText(LOCAL_PROVENANCE_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(CLASSIFIER_PROVENANCE_TEXT)).toBeNull();
    expect(await screen.findByRole("region", { name: /spirits answer/i })).toHaveTextContent("Rules only");
  });

  it("burning E001 moves the verdict to ROLLOUT through the classifier", async () => {
    const loadAnswer = renderView(GRIMSTONE());
    await userEvent.click(screen.getByRole("button", { name: burnName("E001") }));
    await waitFor(() => expect(verdictWord()).toHaveTextContent("ROLLOUT"));
    expect(screen.getByText(LOCAL_PROVENANCE_TEXT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Restore all/ }));
    await waitFor(() => expect(verdictWord()).toHaveTextContent("OOM"));
    expect(loadAnswer).not.toHaveBeenCalled();
  });

  it("offers the bundle's own preset questions when it has them, and all lead to Rules only", async () => {
    renderView(GRIMSTONE());
    const chips = screen.getAllByRole("radio");
    expect(chips.length).toBeGreaterThan(0);
    expect(screen.queryByRole("radio", { name: GENERIC_QUESTIONS[0]! })).toBeNull();
    for (const chip of chips) {
      await userEvent.click(chip);
      await userEvent.click(askButton());
      expect(screen.getByText(LOCAL_PROVENANCE_TEXT)).toBeInTheDocument();
    }
  });

  it("does not tell the reader that only pre-computed questions work", () => {
    renderView(GRIMSTONE());
    expect(screen.getByText(/The rules answer every question on your bundle\./)).toBeInTheDocument();
    expect(screen.queryByText(/Only pre-computed questions/)).toBeNull();
  });

  it("offers the generic questions for an unknown bundle id, and Summon works", async () => {
    const unknown = { ...GRIMSTONE(), bundleId: "00000000-0000-4000-8000-000000000001" };
    renderView(unknown);
    const names = screen.getAllByRole("radio").map((r) => (r as HTMLInputElement).value);
    expect(names).toEqual([...GENERIC_QUESTIONS]);
    for (const q of GENERIC_QUESTIONS) {
      await userEvent.click(screen.getByRole("radio", { name: q }));
      await userEvent.click(askButton());
      await screen.findByRole("region", { name: /spirits answer/i });
      expect(screen.getByText(LOCAL_PROVENANCE_TEXT)).toBeInTheDocument();
    }
  });

  it("shows the local chip, the 'Your bundle' crumb and the local eyebrow", () => {
    renderView(GRIMSTONE());
    expect(screen.getByText("local bundle")).toBeInTheDocument();
    const crumb = screen.getByRole("link", { name: "Your bundle, back to the morgue" });
    expect(crumb).toHaveTextContent("Your bundle");
    expect(crumb).toHaveAttribute("href", "#/");
    expect(screen.queryByRole("link", { name: /^Cases/ })).toBeNull();
    expect(screen.getByText(/^YOUR BUNDLE · /)).toBeInTheDocument();
    expect(screen.queryByText(/^CASE \d+/)).toBeNull();
  });

  it("keeps the built-in header outside local mode", () => {
    render(
      <DataContext.Provider value={{ bundles: [GRIMSTONE()], rejected: [], answerIndex: publicAnswerIndex(), loader: spyLoader().loader }}>
        <IncidentPage bundle={GRIMSTONE()} />
      </DataContext.Provider>,
    );
    expect(screen.queryByText("local bundle")).toBeNull();
    expect(screen.getByRole("link", { name: "Cases, back to the morgue" })).toBeInTheDocument();
  });
});
