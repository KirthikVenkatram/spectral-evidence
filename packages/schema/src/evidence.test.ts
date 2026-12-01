import { describe, expect, it } from "vitest";
import { EvidenceItem, MissingEvidence } from "./evidence.js";

const base = {
  id: "E001",
  kind: "pod_spec",
  source: "pods/x spec",
  capturedAt: "2026-10-31T23:12:10Z",
  timing: "unknown",
  content: "{}",
} as const;

const eventContent = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: "Warning",
    reason: "Unhealthy",
    message: "Liveness probe failed",
    firstTimestamp: "2026-10-31T23:11:26Z",
    lastTimestamp: "2026-10-31T23:11:31Z",
    eventTime: null,
    ...over,
  });

const event = (content: string) => ({ ...base, kind: "event", content });

describe("EvidenceItem", () => {
  it("accepts a valid item", () => {
    expect(EvidenceItem.safeParse(base).success).toBe(true);
  });

  it("accepts empty content", () => {
    expect(EvidenceItem.safeParse({ ...base, content: "" }).success).toBe(true);
  });

  it.each(["E1", "E0001", "e001", "X001", "E00a", ""])("rejects id %j", (id) => {
    expect(EvidenceItem.safeParse({ ...base, id }).success).toBe(false);
  });

  it("rejects unknown kind, timing and keys", () => {
    expect(EvidenceItem.safeParse({ ...base, kind: "dream" }).success).toBe(false);
    expect(EvidenceItem.safeParse({ ...base, timing: "during" }).success).toBe(false);
    expect(EvidenceItem.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it("rejects empty source and non-UTC timestamps", () => {
    expect(EvidenceItem.safeParse({ ...base, source: "" }).success).toBe(false);
    expect(EvidenceItem.safeParse({ ...base, capturedAt: "2026-10-31T23:12:10+02:00" }).success).toBe(false);
    expect(EvidenceItem.safeParse({ ...base, capturedAt: "5m" }).success).toBe(false);
  });
});

describe("event items", () => {
  it("accepts a valid event", () => {
    expect(EvidenceItem.safeParse(event(eventContent())).success).toBe(true);
  });

  it("accepts an event with only eventTime set", () => {
    const content = eventContent({ firstTimestamp: null, lastTimestamp: null, eventTime: "2026-10-31T23:11:26Z" });
    expect(EvidenceItem.safeParse(event(content)).success).toBe(true);
  });

  it("keeps extra event keys", () => {
    const content = eventContent({ count: 3, involvedObject: { kind: "Pod" } });
    expect(EvidenceItem.safeParse(event(content)).success).toBe(true);
  });

  it.each(["5m", "2h13m", "3d", "12 seconds ago", ""])("rejects relative or invalid timestamp %j", (age) => {
    for (const field of ["firstTimestamp", "lastTimestamp", "eventTime"]) {
      const result = EvidenceItem.safeParse(event(eventContent({ [field]: age })));
      expect(result.success, `${field}=${age}`).toBe(false);
    }
  });

  it("rejects an event with all timestamps null", () => {
    const content = eventContent({ firstTimestamp: null, lastTimestamp: null, eventTime: null });
    expect(EvidenceItem.safeParse(event(content)).success).toBe(false);
  });

  it("rejects an event with a missing timestamp field", () => {
    const o = JSON.parse(eventContent()) as Record<string, unknown>;
    delete o["eventTime"];
    expect(EvidenceItem.safeParse(event(JSON.stringify(o))).success).toBe(false);
  });

  it("rejects invalid JSON and non-object JSON", () => {
    for (const content of ["not json", "", "null", "[]", "42"]) {
      expect(EvidenceItem.safeParse(event(content)).success, content).toBe(false);
    }
  });

  it("reports the failure under the content path", () => {
    const result = EvidenceItem.safeParse(event(eventContent({ lastTimestamp: "5m" })));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["content", "lastTimestamp"]);
    }
  });

  it("does not validate content of other kinds as events", () => {
    expect(EvidenceItem.safeParse({ ...base, kind: "previous_logs", content: "not json" }).success).toBe(true);
  });
});

describe("MissingEvidence", () => {
  it("accepts a kind with a reason", () => {
    expect(MissingEvidence.safeParse({ kind: "rollout", reason: "no controller" }).success).toBe(true);
  });

  it("rejects an empty reason, unknown kind and extra keys", () => {
    expect(MissingEvidence.safeParse({ kind: "rollout", reason: "" }).success).toBe(false);
    expect(MissingEvidence.safeParse({ kind: "ghost", reason: "x" }).success).toBe(false);
    expect(MissingEvidence.safeParse({ kind: "rollout", reason: "x", extra: 1 }).success).toBe(false);
  });
});
