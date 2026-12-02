import { describe, expect, it } from "vitest";
import { safeParseEvent } from "./event.js";

const valid = { type: "Warning", reason: "BackOff", message: "Back-off restarting failed container" };

describe("safeParseEvent", () => {
  it("parses a valid event with timestamps and count", () => {
    const parsed = safeParseEvent(
      JSON.stringify({ ...valid, firstTimestamp: "2026-03-01T10:00:00Z", lastTimestamp: null, count: 4 }),
    );
    expect(parsed?.reason).toBe("BackOff");
    expect(parsed?.firstTimestamp).toBe("2026-03-01T10:00:00Z");
    expect(parsed?.count).toBe(4);
  });

  it("parses an event with only the required fields", () => {
    expect(safeParseEvent(JSON.stringify(valid))).toBeDefined();
  });

  it("keeps extra fields instead of rejecting them", () => {
    const parsed = safeParseEvent(JSON.stringify({ ...valid, source: "kubelet" }));
    expect((parsed as Record<string, unknown>).source).toBe("kubelet");
  });

  it("does not validate timestamp format; callers use parseIso", () => {
    const parsed = safeParseEvent(JSON.stringify({ ...valid, lastTimestamp: "yesterday" }));
    expect(parsed?.lastTimestamp).toBe("yesterday");
  });

  it("returns undefined for invalid JSON", () => {
    expect(safeParseEvent("Warning BackOff")).toBeUndefined();
    expect(safeParseEvent("{")).toBeUndefined();
  });

  it.each([
    ["missing reason", { type: "Warning", message: "m" }],
    ["missing message", { type: "Warning", reason: "r" }],
    ["missing type", { reason: "r", message: "m" }],
    ["reason not a string", { ...valid, reason: 1 }],
    ["count as string", { ...valid, count: "4" }],
    ["timestamp as number", { ...valid, lastTimestamp: 1700000000 }],
    ["array", [valid]],
    ["null", null],
  ])("returns undefined for wrong shape: %s", (_label, value) => {
    expect(safeParseEvent(JSON.stringify(value))).toBeUndefined();
  });
});
