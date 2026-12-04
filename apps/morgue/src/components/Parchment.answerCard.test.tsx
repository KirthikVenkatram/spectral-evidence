import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, within } from "@testing-library/react";
import type { Claim } from "@spectral/schema";
import { afterEach, describe, expect, it } from "vitest";
import type { AnswerView } from "./answerView.js";
import { Parchment } from "./Parchment.js";

// Requirements 18.6 and 18.8.
const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), "utf8");
const parchment = read("Parchment.css");
const theme = read("../styles/theme.css");

afterEach(cleanup);

function claim(id: string, level: Claim["level"], ids: string[]): Claim {
  return { id, text: `Text of ${id}`, level, citations: ids.map((evidenceId) => ({ evidenceId, quote: "q" })) };
}

const answer = (claims: Claim[]): AnswerView => ({
  verdict: "OOM",
  claims,
  cannotEstablish: [],
  silent: false,
  provenance: null,
  rulesOnly: true,
});

describe("answer card CSS (18.6)", () => {
  it("never underlines anything inside the answer card, on hover either", () => {
    expect(parchment).toMatch(/\.answer-card\s*{[^}]*text-decoration:\s*none/);
    expect(parchment).toMatch(/\.answer-card \*,\s*\.answer-card \*:hover\s*{[^}]*text-decoration:\s*none/);
    expect(parchment).not.toMatch(/text-decoration:\s*underline/);
  });

  it("keeps 20px padding on the inner card", () => {
    expect(parchment).toMatch(/\.answer-card__inner\s*{[^}]*padding:\s*20px/);
    expect(parchment).toMatch(/\.answer-card > \.answer-card__inner\s*{[^}]*padding:\s*20px/);
  });

  it("shows the focus ring on keyboard focus only", () => {
    expect(theme).toMatch(/:focus-visible\s*{[^}]*outline:\s*2px solid var\(--focus-ring\)/);
    expect(parchment).toMatch(/\.claim-row__body:focus:not\(:focus-visible\)\s*{[^}]*outline:\s*none/);
    // The only outline removal in the answer styles is the mouse-focus one.
    const removals = parchment.match(/[^{}]*{[^}]*outline:\s*(none|0)[^}]*}/g) ?? [];
    expect(removals).toHaveLength(1);
    expect(removals[0]).toContain(":focus:not(:focus-visible)");
  });

  it("renders the claim body as a native button inside the padded card", () => {
    const { container } = render(<Parchment answer={answer([claim("a1", "confirmed", ["E001"])])} />);
    const card = container.querySelector(".answer-card > .answer-card__inner");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByRole("button", { name: /Text of a1/ }).tagName).toBe("BUTTON");
  });
});

describe("supporting facts show each evidence id once per fact (18.8)", () => {
  it("dedupes repeated ids inside a fact but repeats an id across facts", () => {
    const { container } = render(
      <Parchment
        answer={answer([
          claim("a1", "confirmed", ["E001"]),
          claim("a2", "probable", ["E009", "E009", "E001", "E009"]),
          claim("a3", "hypothesis", ["E001", "E001"]),
        ])}
      />,
    );
    const ids = (claimId: string) =>
      Array.from(container.querySelectorAll(`.supporting [data-claim-id="${claimId}"] .citation-chip__id`)).map(
        (n) => n.textContent,
      );
    expect(ids("a2")).toEqual(["E009", "E001"]);
    expect(ids("a3")).toEqual(["E001"]);
  });
});
