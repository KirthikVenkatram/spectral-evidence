import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");
const card = read("./EvidenceCard.css");
const board = read("./EvidenceBoard.css");
const parchment = read("./Parchment.css");
const claimRow = read("./ClaimRow.css");

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("}", start));
}

describe("selected and unselected claim styling (13.4-13.6, 16.12, 18.10)", () => {
  it("selected quotes use the mint-hl tokens and an inset underline", () => {
    const b = block(card, ".evidence-card mark.quote-mark");
    expect(b).toMatch(/background:\s*var\(--mint-hl-bg\)/);
    expect(b).toMatch(/color:\s*var\(--mint-hl-fg\)/);
    expect(b).toMatch(/box-shadow:\s*inset/);
  });

  it("quotes of other claims get a faint mint tint, not the full highlight", () => {
    const b = block(card, ".evidence-card .quote-cited");
    expect(b).toMatch(/background:\s*rgb\(159 242 207 \/ \d+%\)/);
    expect(b).not.toMatch(/--mint-hl-bg/);
  });

  it("the selected headline gets a mint ring", () => {
    const b = block(parchment, ".claim-row--headline.claim-row--selected .claim-row__body");
    expect(b).toMatch(/box-shadow:[^;]*var\(--mint\)/);
  });

  it("each highlighted card gets a mint glow ring", () => {
    const b = block(board, '.evidence-card[data-highlighted="true"]');
    expect(b).toMatch(/box-shadow:[^;]*var\(--mint\)[^;]*rgb\(159 242 207/);
  });

  it("uses no violet", () => {
    for (const css of [card, board, parchment, claimRow]) {
      expect(css).not.toMatch(/167 139 250|#a78bfa|#8b5cf6|var\(--violet\)|aurora-violet/i);
    }
  });
});
