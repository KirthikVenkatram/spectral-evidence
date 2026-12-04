import { cleanup, render } from "@testing-library/react";
import type { Claim, EvidenceBundle } from "@spectral/schema";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { citedEvidenceFor } from "../domain/claimSelection.js";
import { EvidenceBoard } from "./EvidenceBoard.js";
import { Parchment } from "./Parchment.js";
import type { AnswerView } from "./answerView.js";

afterEach(cleanup);

const idArb = fc.integer({ min: 1, max: 30 }).map((n) => `E${String(n).padStart(3, "0")}`);
const presentIdsArb = fc.uniqueArray(idArb, { maxLength: 15 });
const citationArb = fc.record({
  evidenceId: idArb,
  quote: fc.string({ minLength: 1, maxLength: 12 }),
});
const levelArb = fc.constantFrom("confirmed", "probable", "hypothesis");

function makeBundle(ids: string[]): EvidenceBundle {
  return {
    evidence: ids.map((id) => ({
      id,
      kind: "pod-spec",
      source: "synthetic",
      capturedAt: "2026-01-01T00:00:00.000Z",
      timing: "at-incident",
      content: `content of ${id}`,
    })),
    missingEvidence: [],
  } as unknown as EvidenceBundle;
}

function makeClaim(citations: Array<{ evidenceId: string; quote: string }>, level: string): Claim {
  return { id: "C1", text: "A claim", level, citations } as unknown as Claim;
}

describe("citation highlighting", () => {
  // Feature: morgue-ui, Property 9: Citation highlighting matches exactly the cards cited by the selected claim
  // **Validates: Requirements 7.2, 7.8**
  it("highlights exactly the cited cards present in the bundle and burns absent citations", () => {
    fc.assert(
      fc.property(
        presentIdsArb,
        fc.array(citationArb, { minLength: 1, maxLength: 10 }),
        levelArb,
        (presentIds, citations, level) => {
          cleanup();
          const bundle = makeBundle(presentIds);
          const claim = makeClaim(citations, level);
          const present = new Set(presentIds);
          const highlighted = citedEvidenceFor(claim, present);
          const answer: AnswerView = {
            verdict: "v",
            claims: [claim],
            cannotEstablish: [],
            silent: false,
            provenance: null,
            rulesOnly: true,
          };

          const { container } = render(
            <>
              <Parchment answer={answer} selectedClaimId={claim.id} presentEvidenceIds={present} />
              <EvidenceBoard bundle={bundle} highlightedCitations={highlighted} selectedClaimId={claim.id} />
            </>,
          );

          const expected = new Set(citations.map((c) => c.evidenceId).filter((id) => present.has(id)));
          const actual = new Set(
            Array.from(container.querySelectorAll<HTMLElement>("article[data-evidence-id][data-highlighted='true']")).map(
              (el) => el.dataset["evidenceId"]!,
            ),
          );
          expect(actual).toEqual(expected);

          // Every present card is rendered; only cited ones are highlighted.
          expect(container.querySelectorAll("article[data-evidence-id]").length).toBe(present.size);

          // Chips: absent IDs are burned with no button/link; present IDs are buttons.
          const chipsRoot = container.querySelector(".claim-row__citations")!;
          const items = Array.from(chipsRoot.querySelectorAll(":scope > li"));
          expect(items.length).toBe(citations.length);
          items.forEach((li, i) => {
            const id = citations[i]!.evidenceId;
            const burned = li.querySelector(".citation-chip--burned");
            if (present.has(id)) {
              expect(burned).toBeNull();
              const btn = li.querySelector("button.citation-chip");
              expect(btn).not.toBeNull();
              expect(btn!.querySelector(".citation-chip__id")?.textContent).toBe(id);
            } else {
              expect(burned).not.toBeNull();
              expect(burned!.textContent).toContain(id);
              expect(li.querySelector("button, a")).toBeNull();
            }
          });
          cleanup();
        },
      ),
      { numRuns: 150 },
    );
  });
});
