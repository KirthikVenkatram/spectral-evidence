import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
// Visual_Test for the single-column Incident layout (Req 7.2, 7.3, 7.4, 7.6, 3.4). Reads the CSS source.
const read = (f: string) => readFileSync(resolve(__dirname, f), "utf8");
const page = read("./IncidentPage.css");
const header = read("./IncidentHeader.css");
const board = read("./OuijaBoard.css");
const card = read("./EvidenceCard.css");
const parchment = read("./Parchment.css");

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const all = [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))];
  if (all.length === 0) throw new Error(`rule ${selector} not found`);
  return all.map((m) => m[1]).join("\n");
}

describe("single-column incident layout", () => {
  it("is one column by default and three columns only at 1100px and wider", () => {
    expect(rule(page, ".incident__columns")).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\);/);
    const desktop = /@media \(min-width: 1100px\) \{([\s\S]*)\n\}\s*$/.exec(page)?.[1] ?? "";
    expect(desktop).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1\.25fr\) minmax\(0, 1\.1fr\);/);
  });

  it("has no breakpoint other than 1100px and no CSS reordering", () => {
    for (const css of [page, header, board, card, parchment]) {
      const queries = (css.match(/@media[^{]*/g) ?? []).map((q) => q.trim()).filter((q) => !/prefers-reduced-motion/.test(q));
      for (const q of queries) expect(q).toBe("@media (min-width: 1100px)");
      expect(css).not.toMatch(/(^|[\s;{])order\s*:/);
    }
  });

  it("lets grid children shrink so the page does not scroll sideways", () => {
    const grouped = rule(page, ".incident,\n.incident > *,\n.incident__columns,\n.incident__columns > *");
    expect(grouped).toMatch(/min-width:\s*0;/);
    expect(grouped).toMatch(/max-width:\s*100%;/);
    expect(rule(page, ".incident__columns > .evidence-board,\n.incident__columns > .dial-col,\n.incident__columns > .answer-col")).toMatch(/min-width:\s*0;/);
  });

  it("wraps the header and its buttons", () => {
    expect(rule(header, ".incident-bar")).toMatch(/flex-wrap:\s*wrap;/);
    expect(rule(header, ".incident-bar__actions")).toMatch(/flex-wrap:\s*wrap;/);
    expect(rule(header, ".incident-title__h1")).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(rule(page, ".summon")).toMatch(/flex-wrap:\s*wrap;/);
  });

  it("scales the board SVG to the container width", () => {
    expect(rule(board, ".ouija")).toMatch(/width:\s*100%;/);
    expect(rule(board, ".board")).toMatch(/width:\s*100%;/);
    expect(rule(board, ".board__svg")).toMatch(/width:\s*100%;/);
    expect(rule(board, ".board")).toMatch(/max-width:\s*100%;/);
  });

  it("wraps or scrolls long mono names and pre blocks inside their card", () => {
    expect(rule(card, ".evidence-card-id")).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(rule(card, ".evidence-card-header")).toMatch(/flex-wrap:\s*wrap;/);
    expect(rule(card, ".evidence-card .evidence-card-content")).toMatch(/max-width:\s*100%;/);
    expect(rule(parchment, ".answer-card__inner")).toMatch(/overflow-wrap:\s*anywhere;/);
  });
});
