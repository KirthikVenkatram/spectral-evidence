import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(__dirname, file), "utf8");
const page = read("./IncidentPage.css");
const board = read("./EvidenceBoard.css");

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`rule ${selector} not found`);
  return m[1] as string;
}

describe("incident page column layout (Req 5.1-5.4)", () => {
  it("uses the Mockup flex values for the three columns", () => {
    expect(rule(board, ".evidence-board")).toMatch(/flex:\s*1 1 320px;/);
    expect(rule(page, ".dial-col")).toMatch(/flex:\s*1\.25 1 420px;/);
    expect(rule(page, ".answer-col")).toMatch(/flex:\s*1\.1 1 340px;/);
  });

  it("lets every column shrink below its content (no horizontal scroll at 360px)", () => {
    for (const body of [rule(board, ".evidence-board"), rule(page, ".dial-col"), rule(page, ".answer-col")]) {
      expect(body).toMatch(/min-width:\s*0;/);
    }
  });

  it("wraps with gap 20 and top alignment", () => {
    const body = rule(page, ".incident__columns");
    expect(body).toMatch(/display:\s*flex;/);
    expect(body).toMatch(/flex-wrap:\s*wrap;/);
    expect(body).toMatch(/gap:\s*20px;/);
    expect(body).toMatch(/align-items:\s*flex-start;/);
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
