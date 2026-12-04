// @vitest-environment node
import { describe, expect, it } from "vitest";
import { citedIdSet, claimIdsCiting, claimSummary, levelIndex } from "./claimSource.js";

const claims = [
  {
    id: "a1",
    citations: [
      { evidenceId: "E001", quote: "q" },
      { evidenceId: "E009", quote: "q" },
    ],
  },
  { id: "a2", citations: [{ evidenceId: "E001", quote: "q" }] },
  { id: "a3", citations: [] },
];

describe("claimSource", () => {
  it("orders levels from hypothesis to confirmed", () => {
    expect(levelIndex("hypothesis")).toBe(0);
    expect(levelIndex("probable")).toBe(1);
    expect(levelIndex("confirmed")).toBe(2);
  });

  it("collects every cited evidence ID", () => {
    expect([...citedIdSet(claims)].sort()).toEqual(["E001", "E009"]);
  });

  it("summarises a claim as its level and first two cited IDs, never its text", () => {
    expect(claimSummary({ level: "probable", citations: [{ evidenceId: "E009", quote: "q" }, { evidenceId: "E006", quote: "q" }, { evidenceId: "E001", quote: "q" }] })).toBe(
      "probable, by E009 and E006",
    );
    expect(claimSummary({ level: "confirmed", citations: [{ evidenceId: "E001", quote: "a" }, { evidenceId: "E001", quote: "b" }] })).toBe(
      "confirmed, by E001",
    );
    expect(claimSummary({ level: "hypothesis", citations: [] })).toBe("hypothesis");
    expect(claimSummary(undefined)).toBeUndefined();
  });

  it("lists the claims that cite an item, in claim order", () => {
    expect(claimIdsCiting(claims, "E001")).toEqual(["a1", "a2"]);
    expect(claimIdsCiting(claims, "E009")).toEqual(["a1"]);
    expect(claimIdsCiting(claims, "E777")).toEqual([]);
  });
});
