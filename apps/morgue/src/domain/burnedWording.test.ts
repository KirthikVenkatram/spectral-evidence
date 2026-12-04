import { describe, expect, it } from "vitest";
import { burnedWording } from "./burnedWording";

describe("burnedWording", () => {
  it("rewrites the stored reason", () => {
    expect(burnedWording("events: removed in Evidence Challenge")).toBe("events: burned by you");
  });
  it("rewrites any other mention of Evidence Challenge", () => {
    expect(burnedWording("the Evidence Challenge dropped it")).toBe("the burned by you dropped it");
  });
  it("leaves other text alone", () => {
    expect(burnedWording("current_logs: container worker produced no output")).toBe(
      "current_logs: container worker produced no output",
    );
  });
});
