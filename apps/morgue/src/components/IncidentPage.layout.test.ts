import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(__dirname, file), "utf8");
const page = read("./IncidentPage.css");
const board = read("./EvidenceBoard.css");
const tsx = read("./IncidentPage.tsx");

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`rule ${selector} not found`);
  return m[1] as string;
}

const desktop = /@media \(min-width: 1100px\) \{([\s\S]*)\n\}\s*$/.exec(page)?.[1] ?? "";

describe("incident page column layout (Req 7.1, 7.4, 7.6)", () => {
  it("uses one column by default and three explicitly placed columns from 1100px", () => {
    const base = rule(page, ".incident__columns");
    expect(base).toMatch(/display:\s*grid;/);
    expect(base).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\);/);
    expect(base).toMatch(/gap:\s*20px;/);
    expect(base).toMatch(/align-items:\s*start;/);
    expect(rule(desktop, ".incident__columns")).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1\.25fr\) minmax\(0, 1\.1fr\);/);
    expect(rule(desktop, ".incident__columns > .evidence-board")).toMatch(/grid-column:\s*1;[\s\S]*grid-row:\s*1;/);
    expect(rule(desktop, ".incident__columns > .dial-col")).toMatch(/grid-column:\s*2;[\s\S]*grid-row:\s*1;/);
    expect(rule(desktop, ".incident__columns > .answer-col")).toMatch(/grid-column:\s*3;[\s\S]*grid-row:\s*1;/);
  });

  it("has no intermediate layout: the only width media query is min-width 1100px", () => {
    const queries = (page.match(/@media[^{]*/g) ?? []).map((q) => q.trim());
    const layout = queries.filter((q) => !/prefers-reduced-motion/.test(q));
    expect(layout).toEqual(["@media (min-width: 1100px)"]);
  });

  it("lets every column shrink below its content (no horizontal scroll)", () => {
    expect(rule(page, ".incident__columns > .evidence-board,\n.incident__columns > .dial-col,\n.incident__columns > .answer-col")).toMatch(
      /min-width:\s*0;/,
    );
    expect(rule(board, ".evidence-board")).toMatch(/min-width:\s*0;/);
  });

  it("uses opaque panel surfaces, not .glass", () => {
    expect(tsx).toMatch(/className="dial-col panel"/);
    expect(tsx).toMatch(/className="answer-col panel"/);
    expect(tsx).not.toMatch(/glass/);
    expect(page).not.toMatch(/glass|--text-[23]|--violet/);
  });

  it("caps the container at 1440px with the Mockup padding", () => {
    const body = rule(page, ".incident");
    expect(body).toMatch(/max-width:\s*1440px;/);
    expect(body).toMatch(/padding:\s*20px clamp\(16px, 3vw, 40px\) 48px;/);
  });

  it("never reorders columns with CSS order", () => {
    const declaration = /^\s*order\s*:/m;
    expect(page).not.toMatch(declaration);
    expect(board).not.toMatch(declaration);
  });
});
