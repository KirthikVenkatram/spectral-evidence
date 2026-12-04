import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRoute, parseRoute } from "./route.js";

describe("local route", () => {
  it("parses #/local/<id>", () => {
    expect(parseRoute("#/local/abc")).toEqual({ kind: "local", bundleId: "abc" });
  });

  it("falls back to home for an empty, nested or malformed local id", () => {
    for (const hash of ["#/local/", "#/local/a/b", "#/local/%E0%A4%A"]) {
      expect(parseRoute(hash)).toEqual({ kind: "home" });
    }
  });

  it("round-trips any non-empty id, and keeps the two routes apart", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), (id) => {
        expect(parseRoute(formatRoute({ kind: "local", bundleId: id }))).toEqual({ kind: "local", bundleId: id });
        expect(parseRoute(formatRoute({ kind: "incident", bundleId: id }))).toEqual({ kind: "incident", bundleId: id });
      }),
      { numRuns: 100 },
    );
  });
});
