import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);
import type { Claim } from "@spectral/schema";
import { ClaimRow } from "./ClaimRow.js";
import { LevelBadge } from "./LevelBadge.js";

const LEVELS = ["confirmed", "probable", "hypothesis"] as const;

function claim(level: Claim["level"], citations: Claim["citations"]): Claim {
  return { id: "c1", text: "the container ran out of memory", level, citations };
}

describe("LevelBadge", () => {
  it.each(LEVELS)("carries %s as text", (level) => {
    const { container } = render(<LevelBadge level={level} />);
    expect(container.textContent).toBe(level);
    expect(container.querySelector(`.level-badge--${level}`)).not.toBeNull();
  });
});

describe("ClaimRow supporting fact", () => {
  it("renders level pill, text, and one id chip per evidence id", () => {
    render(
      <ul>
        <ClaimRow
          claim={claim("confirmed", [
            { evidenceId: "E001", quote: "OOMKilled" },
            { evidenceId: "E001", quote: "exit code 137" },
            { evidenceId: "E002", quote: "memory" },
          ])}
        />
      </ul>,
    );
    expect(screen.getByText("confirmed")).toBeTruthy();
    expect(screen.getByText("the container ran out of memory")).toBeTruthy();
    const chips = within(screen.getByRole("list", { name: "Citations for claim c1" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["E001", "E002"]);
  });

  it("marks the row with its level class", () => {
    const { container } = render(
      <ul>
        <ClaimRow claim={claim("hypothesis", [{ evidenceId: "E001", quote: "q" }])} />
      </ul>,
    );
    expect(container.querySelector(".claim-row--hypothesis")).not.toBeNull();
  });

  it("shows each distinct evidence id exactly once (property)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LEVELS),
        fc.array(fc.integer({ min: 1, max: 6 }), { minLength: 1, maxLength: 10 }),
        (level, nums) => {
          const citations = nums.map((n) => ({ evidenceId: `E00${n}`, quote: "q" }));
          const { container, unmount } = render(
            <ul>
              <ClaimRow claim={claim(level, citations)} />
            </ul>,
          );
          const shown = Array.from(container.querySelectorAll(".citation-chip__id")).map((e) => e.textContent);
          unmount();
          expect(shown).toEqual([...new Set(citations.map((c) => c.evidenceId))]);
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe("ClaimRow.css", () => {
  const css = readFileSync("src/components/ClaimRow.css", "utf8");

  it("uses JetBrains Mono and the mint tint for chips", () => {
    expect(css).toMatch(/--font-mono/);
    expect(css).toMatch(/--mint-hl-bg/);
  });

  it("styles confirmed solid, probable outline, hypothesis italic", () => {
    expect(css).toMatch(/level-badge--confirmed\s*{[^}]*background: var\(--ink\)/);
    expect(css).toMatch(/level-badge--probable\s*{[^}]*background: transparent/);
    expect(css).toMatch(/level-badge--hypothesis\s*{[^}]*font-style: italic/);
  });

  it("introduces no hard-coded hex colours", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("ClaimRow headline chip quote", () => {
  it("does not wrap a quote that already starts and ends with a double quote", () => {
    const quote = '"changeCause": "release v2.4.0"';
    render(<ClaimRow variant="headline" claim={claim("probable", [{ evidenceId: "E009", quote }])} />);
    const chip = screen.getByRole("button", { name: /E009/ });
    expect(chip.textContent).toBe(`E009${quote}`);
    expect(chip.textContent).not.toContain('""');
  });
});
