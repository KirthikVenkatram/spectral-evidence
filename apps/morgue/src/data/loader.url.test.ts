import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { resolveDataUrl } from "./loader.js";

const segment = fc.stringMatching(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,11}$/).filter((s) => s !== "." && s !== "..");
const relPath = fc.array(segment, { minLength: 1, maxLength: 4 }).map((s) => s.join("/"));
const baseCore = fc.array(segment, { minLength: 0, maxLength: 3 }).map((s) => "/" + s.join("/"));
const baseArb = fc
  .tuple(baseCore, fc.integer({ min: 0, max: 3 }))
  .map(([core, n]) => (core === "/" ? "/" : core) + "/".repeat(n));

describe("resolveDataUrl", () => {
  // Feature: morgue-ui, Property 15: Data-loader URLs always resolve under the configured base path
  // **Validates: Requirements 2.1, 11.7**
  it("resolves under the base path with exactly one slash and no escape", () => {
    fc.assert(
      fc.property(baseArb, relPath, fc.integer({ min: 0, max: 2 }), (base, path, lead) => {
        const url = resolveDataUrl(base, "/".repeat(lead) + path);
        const trimmed = base.replace(/\/+$/, "");
        expect(url).toBe(`${trimmed}/${path}`);
        expect(url.startsWith(trimmed + "/")).toBe(true);
        expect(url).not.toMatch(/\/\//);
        expect(url.split("/")).not.toContain("..");
      }),
      { numRuns: 200 },
    );
  });

  it("handles the root base and a trailing-slash base identically", () => {
    expect(resolveDataUrl("/", "data/index.json")).toBe("/data/index.json");
    expect(resolveDataUrl("/app/", "data/index.json")).toBe(resolveDataUrl("/app", "data/index.json"));
  });
});
