import { describe, expect, it } from "vitest";
import { safeParseRollout } from "./rollout.js";

const rs = { name: "web-abc", revision: 2, changeCause: "kubectl set image", creationTimestamp: "2026-03-01T10:00:00Z" };

describe("safeParseRollout", () => {
  it("parses a valid rollout", () => {
    const parsed = safeParseRollout(
      JSON.stringify({ deployment: "web", replicaSets: [rs, { ...rs, name: "web-def", revision: 3, changeCause: null }] }),
    );
    expect(parsed?.deployment).toBe("web");
    expect(parsed?.replicaSets).toHaveLength(2);
    expect(parsed?.replicaSets[1]?.changeCause).toBeNull();
  });

  it("accepts an empty replicaSets array", () => {
    expect(safeParseRollout(JSON.stringify({ replicaSets: [] }))?.replicaSets).toEqual([]);
  });

  it("keeps extra fields instead of rejecting them", () => {
    const parsed = safeParseRollout(JSON.stringify({ replicaSets: [{ ...rs, replicas: 3 }], strategy: "RollingUpdate" }));
    expect((parsed as Record<string, unknown>).strategy).toBe("RollingUpdate");
  });

  it("does not validate timestamp format; callers use parseIso", () => {
    const parsed = safeParseRollout(JSON.stringify({ replicaSets: [{ ...rs, creationTimestamp: "Mar 1 2026" }] }));
    expect(parsed?.replicaSets[0]?.creationTimestamp).toBe("Mar 1 2026");
  });

  it("returns undefined for invalid JSON", () => {
    expect(safeParseRollout("{replicaSets:")).toBeUndefined();
    expect(safeParseRollout("")).toBeUndefined();
  });

  it.each([
    ["missing replicaSets", { deployment: "web" }],
    ["replicaSets not an array", { replicaSets: {} }],
    ["revision as string", { replicaSets: [{ ...rs, revision: "2" }] }],
    ["changeCause missing", { replicaSets: [{ name: "a", revision: 1, creationTimestamp: "2026-03-01T10:00:00Z" }] }],
    ["creationTimestamp missing", { replicaSets: [{ name: "a", revision: 1, changeCause: null }] }],
    ["bare array", [rs]],
    ["null", null],
  ])("returns undefined for wrong shape: %s", (_label, value) => {
    expect(safeParseRollout(JSON.stringify(value))).toBeUndefined();
  });
});
