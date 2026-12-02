import type { EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { nodeMemoryRule } from "./nodeMemory.js";

type Cond = { type: string; status: string };

function nodeItem(id: string, conditions: Cond[], pretty = false) {
  return {
    id,
    kind: "node_condition",
    source: "node/worker-1",
    capturedAt: "2026-03-01T10:00:00Z",
    timing: "at_capture",
    content: JSON.stringify({ node: "worker-1", conditions }, null, pretty ? 2 : undefined),
  };
}

function rawItem(id: string, kind: string, content: string) {
  return { ...nodeItem(id, []), kind, content };
}

// The rule reads only `evidence`, so a minimal bundle is enough.
function bundleOf(...evidence: unknown[]): EvidenceBundle {
  return { evidence } as unknown as EvidenceBundle;
}

describe("nodeMemoryRule", () => {
  it("confirms no memory pressure when MemoryPressure is False (9.1)", () => {
    const item = nodeItem("E005", [
      { type: "Ready", status: "True" },
      { type: "MemoryPressure", status: "False" },
    ]);
    const result = nodeMemoryRule(bundleOf(item));
    expect(result).toEqual({
      id: "node-memory",
      level: "confirmed",
      text: "node was not under memory pressure",
      citations: [{ evidenceId: "E005", quote: '"type":"MemoryPressure","status":"False"' }],
    });
    expect(item.content).toContain(result!.citations[0]!.quote);
    expect(result!.category).toBeUndefined();
  });

  it("quotes the status verbatim from pretty-printed content", () => {
    const item = nodeItem("E005", [{ type: "MemoryPressure", status: "False" }], true);
    const result = nodeMemoryRule(bundleOf(item));
    expect(result?.level).toBe("confirmed");
    expect(item.content).toContain(result!.citations[0]!.quote);
  });

  it("reports probable memory pressure when MemoryPressure is True (9.2)", () => {
    const item = nodeItem("E005", [{ type: "MemoryPressure", status: "True" }]);
    const result = nodeMemoryRule(bundleOf(item));
    expect(result?.id).toBe("node-memory");
    expect(result?.level).toBe("probable");
    expect(result?.text).toMatch(/memory pressure/);
    expect(result?.text).toMatch(/contributing factor/);
    expect(result?.citations).toEqual([{ evidenceId: "E005", quote: '"type":"MemoryPressure","status":"True"' }]);
    expect(item.content).toContain(result!.citations[0]!.quote);
  });

  it("uses the item with the first id when items disagree, whatever the array order (9.3)", () => {
    const pressured = nodeItem("E002", [{ type: "MemoryPressure", status: "True" }]);
    const healthy = nodeItem("E009", [{ type: "MemoryPressure", status: "False" }]);

    for (const order of [[pressured, healthy], [healthy, pressured]]) {
      const result = nodeMemoryRule(bundleOf(...order));
      expect(result?.level).toBe("probable");
      expect(result?.citations).toHaveLength(1);
      expect(result?.citations[0]?.evidenceId).toBe("E002");
    }

    const healthyFirst = nodeItem("E001", [{ type: "MemoryPressure", status: "False" }]);
    const result = nodeMemoryRule(bundleOf(pressured, healthyFirst));
    expect(result?.level).toBe("confirmed");
    expect(result?.citations[0]?.evidenceId).toBe("E001");
  });

  it("skips an unusable item and uses a later valid one", () => {
    const bad = rawItem("E001", "node_condition", "not json");
    const good = nodeItem("E004", [{ type: "MemoryPressure", status: "False" }]);
    expect(nodeMemoryRule(bundleOf(bad, good))?.citations[0]?.evidenceId).toBe("E004");
  });

  it("returns undefined when there is no node_condition item", () => {
    expect(nodeMemoryRule(bundleOf())).toBeUndefined();
    expect(nodeMemoryRule(bundleOf(rawItem("E001", "event", "{}")))).toBeUndefined();
  });

  it("ignores MemoryPressure content in items of other kinds", () => {
    const wrongKind = {
      ...nodeItem("E001", [{ type: "MemoryPressure", status: "False" }]),
      kind: "container_status",
    };
    expect(nodeMemoryRule(bundleOf(wrongKind))).toBeUndefined();
  });

  it("returns undefined when no MemoryPressure condition exists", () => {
    const item = nodeItem("E001", [{ type: "Ready", status: "True" }, { type: "DiskPressure", status: "False" }]);
    expect(nodeMemoryRule(bundleOf(item))).toBeUndefined();
  });

  it("returns undefined when MemoryPressure status is Unknown", () => {
    const item = nodeItem("E001", [{ type: "MemoryPressure", status: "Unknown" }]);
    expect(nodeMemoryRule(bundleOf(item))).toBeUndefined();
  });

  it.each([
    ["invalid JSON", "{not json"],
    ["empty string", ""],
    ["JSON null", "null"],
    ["conditions is not an array", JSON.stringify({ conditions: "MemoryPressure" })],
    ["conditions missing", JSON.stringify({ node: "worker-1" })],
    ["condition without status", JSON.stringify({ conditions: [{ type: "MemoryPressure" }] })],
  ])("treats malformed content as no evidence: %s (9.1, 9.2)", (_name, content) => {
    expect(nodeMemoryRule(bundleOf(rawItem("E001", "node_condition", content)))).toBeUndefined();
  });

  it("sets no category, so the claim never maps to a verdict (9.4)", () => {
    for (const status of ["True", "False"]) {
      const item = nodeItem("E001", [{ type: "MemoryPressure", status }]);
      const result = nodeMemoryRule(bundleOf(item));
      expect(result).toBeDefined();
      expect(result).not.toHaveProperty("category");
    }
  });

  it("does not mutate the bundle", () => {
    const bundle = bundleOf(nodeItem("E001", [{ type: "MemoryPressure", status: "False" }]));
    const before = JSON.stringify(bundle);
    nodeMemoryRule(bundle);
    expect(JSON.stringify(bundle)).toBe(before);
  });
});
