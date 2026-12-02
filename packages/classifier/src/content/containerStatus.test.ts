import { describe, expect, it } from "vitest";
import { safeParseContainerStatus } from "./containerStatus.js";

describe("safeParseContainerStatus", () => {
  it("parses a valid terminated status", () => {
    const content = JSON.stringify({
      name: "app",
      lastState: { terminated: { exitCode: 137, reason: "OOMKilled", finishedAt: "2026-03-01T10:00:00Z" } },
      restartCount: 3,
    });
    const parsed = safeParseContainerStatus(content);
    expect(parsed?.name).toBe("app");
    expect(parsed?.lastState?.terminated?.reason).toBe("OOMKilled");
    expect(parsed?.lastState?.terminated?.exitCode).toBe(137);
  });

  it("accepts null optional fields and a waiting state", () => {
    const parsed = safeParseContainerStatus(
      JSON.stringify({ name: "app", state: { waiting: { reason: "ImagePullBackOff", message: null } }, lastState: null }),
    );
    expect(parsed?.state?.waiting?.reason).toBe("ImagePullBackOff");
  });

  it("keeps extra fields instead of rejecting them", () => {
    const parsed = safeParseContainerStatus(JSON.stringify({ name: "app", image: "x:1", state: { running: {} } }));
    expect(parsed).toBeDefined();
    expect((parsed as Record<string, unknown>).image).toBe("x:1");
  });

  it("returns undefined for invalid JSON", () => {
    expect(safeParseContainerStatus("{not json")).toBeUndefined();
    expect(safeParseContainerStatus("")).toBeUndefined();
  });

  it.each([
    ["missing name", { state: {} }],
    ["name not a string", { name: 5 }],
    ["exitCode as string", { name: "a", lastState: { terminated: { exitCode: "137" } } }],
    ["terminated as string", { name: "a", state: { terminated: "x" } }],
    ["restartCount as string", { name: "a", restartCount: "2" }],
    ["array", []],
    ["string", "app"],
    ["null", null],
  ])("returns undefined for wrong shape: %s", (_label, value) => {
    expect(safeParseContainerStatus(JSON.stringify(value))).toBeUndefined();
  });
});
