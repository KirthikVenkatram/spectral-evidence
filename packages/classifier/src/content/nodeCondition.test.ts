import { describe, expect, it } from "vitest";
import { safeParseNodeCondition } from "./nodeCondition.js";

describe("safeParseNodeCondition", () => {
  it("parses a valid node condition list", () => {
    const parsed = safeParseNodeCondition(
      JSON.stringify({
        node: "worker-1",
        conditions: [
          { type: "MemoryPressure", status: "True", reason: "KubeletHasInsufficientMemory", lastTransitionTime: "2026-03-01T10:00:00Z" },
          { type: "Ready", status: "True", reason: null },
        ],
      }),
    );
    expect(parsed?.node).toBe("worker-1");
    expect(parsed?.conditions).toHaveLength(2);
    expect(parsed?.conditions[0]?.type).toBe("MemoryPressure");
  });

  it("accepts an empty conditions array and a missing node", () => {
    expect(safeParseNodeCondition(JSON.stringify({ conditions: [] }))?.conditions).toEqual([]);
  });

  it("keeps extra fields instead of rejecting them", () => {
    const parsed = safeParseNodeCondition(
      JSON.stringify({ conditions: [{ type: "Ready", status: "True", lastHeartbeatTime: "x" }], capacity: {} }),
    );
    expect(parsed).toBeDefined();
    expect((parsed as Record<string, unknown>).capacity).toEqual({});
  });

  it("does not validate transition time format; callers use parseIso", () => {
    const parsed = safeParseNodeCondition(
      JSON.stringify({ conditions: [{ type: "Ready", status: "True", lastTransitionTime: "2026-03-01T10:00:00+02:00" }] }),
    );
    expect(parsed?.conditions[0]?.lastTransitionTime).toBe("2026-03-01T10:00:00+02:00");
  });

  it("returns undefined for invalid JSON", () => {
    expect(safeParseNodeCondition("not json")).toBeUndefined();
    expect(safeParseNodeCondition("")).toBeUndefined();
  });

  it.each([
    ["missing conditions", { node: "n" }],
    ["conditions not an array", { conditions: "Ready" }],
    ["entry missing status", { conditions: [{ type: "Ready" }] }],
    ["entry type not a string", { conditions: [{ type: 1, status: "True" }] }],
    ["bare array", [{ type: "Ready", status: "True" }]],
    ["null", null],
  ])("returns undefined for wrong shape: %s", (_label, value) => {
    expect(safeParseNodeCondition(JSON.stringify(value))).toBeUndefined();
  });
});
