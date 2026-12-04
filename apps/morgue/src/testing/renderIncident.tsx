import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceBundle } from "@spectral/schema";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { IncidentPage } from "../components/IncidentPage.js";
import { publicAnswerIndex, publicLoader } from "./fixtures.js";

/** Name of the button that asks the question. */
export const ASK_NAME = /^(Ask the spirits|Summon the answer)$/;

export const askButton = () => screen.getByRole("button", { name: ASK_NAME });

/** Renders the IncidentPage over the real public answer files. */
export function renderIncident(bundle: EvidenceBundle, loader: DataLoader = publicLoader([bundle])) {
  const answerIndex = publicAnswerIndex();
  return render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
}

/** Renders the page, presses the ask button and waits for the displayed answer. */
export async function renderAsked(bundle: EvidenceBundle) {
  renderIncident(bundle);
  await userEvent.click(askButton());
  await screen.findByRole("region", { name: /spirits answer/i });
}
