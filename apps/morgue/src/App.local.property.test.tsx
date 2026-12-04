import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import fc from "fast-check";
import { parseBundle, verifyManifest } from "@spectral/schema";
import { forcedBundleArb, validBundleArb } from "@spectral/schema/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { LOCAL_PROVENANCE_TEXT } from "./components/ProvenanceFooter.js";
import type { DataLoader } from "./data/loader.js";
import { classifySafely } from "./domain/liveVerdict.js";
import { publicAnswerIndex } from "./testing/fixtures.js";
import { clearMatchMedia } from "./testing/motion.js";
import { askButton } from "./testing/renderIncident.js";

const loadAnswer = vi.fn<DataLoader["loadAnswer"]>(async (file) => ({ ok: false, file, issues: ["unused"] }));
const loader: DataLoader = {
  loadBundles: async () => ({ bundles: [], rejected: [] }),
  loadAnswerIndex: async () => ({ ok: true, value: publicAnswerIndex() }),
  loadAnswer,
};

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
  loadAnswer.mockClear();
});
afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("local route (property)", () => {
  it("shows the classifier's verdict and only the Rules only state, for any bundle that passes validation", async () => {
    const bundles = fc.oneof(validBundleArb({ maxEvidence: 5 }), forcedBundleArb({ maxEvidence: 6 }));
    let ran = 0;
    await fc.assert(
      fc.asyncProperty(bundles, async (generated) => {
        const text = JSON.stringify(generated);
        const parsed = parseBundle(JSON.parse(text));
        fc.pre(parsed.success);
        if (!parsed.success) return;
        fc.pre(verifyManifest(parsed.data).ok);

        cleanup();
        window.location.hash = "";
        ran += 1;
        render(<App loader={loader} />);
        const zone = await screen.findByRole("group", { name: "Drop a bundle here" });
        fireEvent.drop(zone, {
          dataTransfer: { types: ["Files"], files: [new File([text], "bundle.json", { type: "application/json" })] },
        });

        const tile = await screen.findByTestId("verdict-tile");
        const expected = classifySafely(parsed.data).verdict;
        expect(tile).toHaveTextContent(expected);

        // Before asking: Rules only footer, no answer.
        expect(screen.queryByRole("region", { name: /spirits answer/i })).toBeNull();
        expect(document.querySelector(".provenance-footer")).toHaveTextContent(LOCAL_PROVENANCE_TEXT);

        // After asking: the Rules only label and footer, never model provenance.
        fireEvent.click(askButton());
        await screen.findByRole("region", { name: /spirits answer/i });
        expect(screen.getByText("Rules only")).toBeInTheDocument();
        const footers = document.querySelectorAll(".provenance-footer");
        expect(footers).toHaveLength(1);
        expect(footers[0]!.textContent).toBe(LOCAL_PROVENANCE_TEXT);
        expect(document.body.textContent).not.toMatch(/pre-computed|certainty capped|quotes verified/);
        expect(loadAnswer).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.getByTestId("verdict-tile")).toHaveTextContent(expected));

      }),
      { numRuns: 100 },
    );
    expect(ran).toBeGreaterThanOrEqual(100);
  }, 120_000);
});
