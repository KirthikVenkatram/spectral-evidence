import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Visual_Test for the mobile home page (Req 5.9, 5.10). Reads the CSS source.
const css = readFileSync(resolve(__dirname, "./HomeScreen.css"), "utf8");

const mobile = /@media \(max-width: 1099\.98px\) \{([\s\S]*)\n\}\s*$/.exec(css)?.[1] ?? "";

function rule(block: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(block);
  if (!m) throw new Error(`rule ${selector} not found`);
  return m[1] as string;
}

describe("mobile home page layout (Req 5.9, 5.10)", () => {
  it("has one layout breakpoint, 1100px, and no intermediate layout", () => {
    expect(mobile).not.toBe("");
    const queries = (css.match(/@media[^{]*/g) ?? []).map((q) => q.trim()).filter((q) => !/prefers-reduced-motion/.test(q));
    expect(queries).toEqual(["@media (max-width: 1099.98px)"]);
  });

  it("shows the Drawers as a horizontal scroll-snap row", () => {
    const list = rule(mobile, ".drawer-list");
    expect(list).toMatch(/display:\s*flex;/);
    expect(list).toMatch(/flex-wrap:\s*nowrap;/);
    expect(list).toMatch(/overflow-x:\s*auto;/);
    expect(list).toMatch(/scroll-snap-type:\s*x mandatory;/);
    expect(rule(mobile, ".drawer-item")).toMatch(/scroll-snap-align:\s*start;/);
  });

  it("sizes each Drawer so the row, not the page, scrolls", () => {
    expect(rule(mobile, ".drawer-item")).toMatch(/flex:\s*0 0 min\(78vw, 280px\);/);
  });

  it("uses a single column hero whose children do not keep flex bases", () => {
    expect(rule(mobile, ".hero")).toMatch(/flex-direction:\s*column;/);
    expect(rule(mobile, ".hero__copy,\n  .hero__preview")).toMatch(/flex:\s*none;/);
  });

  it("clips page-level horizontal overflow and avoids the 100vw footer bleed", () => {
    expect(rule(mobile, ".home")).toMatch(/overflow-x:\s*clip;/);
    expect(rule(mobile, ".home-footer")).not.toMatch(/100vw/);
  });

  it("leaves the desktop Drawer grid and no-order rule untouched outside the query", () => {
    const outside = css.replace(mobile, "");
    expect(rule(outside, ".drawer-list")).toMatch(/grid-template-columns:\s*repeat\(auto-fill, minmax\(230px, 1fr\)\);/);
    expect(css).not.toMatch(/(^|[\s;{])order\s*:/);
  });
});
