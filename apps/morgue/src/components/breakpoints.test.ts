import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Req 1.5, 5.10, 7.2-7.6: one layout breakpoint (1100px) across every component stylesheet. */
const dir = __dirname;
const files = readdirSync(dir).filter((f) => f.endsWith(".css"));

function widthQueries(css: string): string[] {
  return (css.match(/@media[^{]*/g) ?? []).map((q) => q.trim()).filter((q) => /width/.test(q));
}

describe("component CSS breakpoints", () => {
  it("finds the stylesheets", () => {
    expect(files).toContain("IncidentPage.css");
    expect(files).toContain("HomeScreen.css");
  });

  it("uses 1100px as the only layout breakpoint, plus the documented 599.98px timeline query (Req 7.5)", () => {
    const allowed: Record<string, string[]> = {
      "IncidentPage.css": ["@media (min-width: 1100px)"],
      "HomeScreen.css": ["@media (max-width: 1099.98px)"],
      "TimelineStrip.css": ["@media (max-width: 599.98px)"],
    };
    for (const file of files) {
      const queries = widthQueries(readFileSync(resolve(dir, file), "utf8"));
      expect({ file, queries }).toEqual({ file, queries: allowed[file] ?? [] });
    }
  });

  it("never reorders with CSS `order` in the incident or home stylesheets", () => {
    for (const file of ["IncidentPage.css", "HomeScreen.css"]) {
      expect(readFileSync(resolve(dir, file), "utf8")).not.toMatch(/(^|[\s;{])order\s*:/);
    }
  });
});
