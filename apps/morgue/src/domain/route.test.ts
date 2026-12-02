import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRoute, parseRoute } from "./route";

// Printable ASCII including "/", "%", "?" and spaces, but never "#".
const bundleIdArb = fc
  .string({ minLength: 1, maxLength: 60 })
  .filter((s) => s.length > 0 && !s.includes("#"));

describe("route", () => {
  // Feature: morgue-ui, Property 12: Hash route round-trips through a bundle ID
  it("round-trips incident routes through a bundle ID", () => {
    fc.assert(
      fc.property(bundleIdArb, (bundleId) => {
        expect(parseRoute(formatRoute({ kind: "incident", bundleId }))).toEqual({
          kind: "incident",
          bundleId,
        });
      }),
      { numRuns: 100 },
    );
  });

  it("round-trips the home route", () => {
    expect(parseRoute(formatRoute({ kind: "home" }))).toEqual({ kind: "home" });
  });
});
