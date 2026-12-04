// @vitest-environment node
import { describe, expect, it } from "vitest";
import { evidenceSummary, kindLabel } from "./evidenceSummary.js";

describe("evidenceSummary", () => {
  it("reads 'reason: message' for an event", () => {
    const content = JSON.stringify({ reason: "BackOff", message: "Back-off restarting failed container" });
    expect(evidenceSummary({ kind: "event", content })).toBe("BackOff: Back-off restarting failed container");
  });

  it("uses the reason alone when there is no message", () => {
    expect(evidenceSummary({ kind: "event", content: JSON.stringify({ reason: "Scheduled" }) })).toBe("Scheduled");
  });

  it("uses the first non-empty line for other kinds", () => {
    expect(evidenceSummary({ kind: "previous_logs", content: "\n\nfirst line\nsecond" })).toBe("first line");
  });

  it("clips long text to 90 characters with an ellipsis", () => {
    const out = evidenceSummary({ kind: "current_logs", content: "x".repeat(300) });
    expect(out).toHaveLength(90);
    expect(out.endsWith("…")).toBe(true);
  });

  it("handles empty content and broken JSON", () => {
    expect(evidenceSummary({ kind: "pod_spec", content: "" })).toBe("(empty)");
    expect(evidenceSummary({ kind: "event", content: "{broken" })).toBe("{broken");
  });

  it("shows kinds with spaces", () => {
    expect(kindLabel("container_status")).toBe("container status");
  });
});
