import type { EvidenceBundle } from "@spectral/schema";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classify, classifyWith } from "./classify.js";
import { Findings } from "./findings.js";
import * as publicApi from "./index.js";
import { RULES } from "./rules/registry.js";
import type { NamedRule, RuleId } from "./rules/types.js";

type Item = EvidenceBundle["evidence"][number];

const item = (id: string, kind: Item["kind"], content: string): Item => ({
  id,
  kind,
  source: "src",
  capturedAt: "2026-10-31T23:12:10Z",
  timing: "unknown",
  content,
});

function bundle(evidence: Item[], trigger: EvidenceBundle["trigger"] = "container_terminated"): EvidenceBundle {
  return {
    schemaVersion: "1.0.0",
    bundleId: "test-bundle",
    collectedAt: "2026-10-31T23:12:15Z",
    cluster: "kind-spectral",
    namespace: "haunted",
    pod: { name: "p", uid: "u", node: "n", labels: { run: "p" }, ownerReferences: [] },
    trigger,
    evidence,
    missingEvidence: [],
    manifest: { algorithm: "sha256", entries: [] },
    redaction: { rulesVersion: "0.0.0", redactedCount: 0 },
  } as EvidenceBundle;
}

const oomItem = item(
  "E001",
  "container_status",
  JSON.stringify({
    name: "c",
    state: { terminated: { exitCode: 137, reason: "OOMKilled" } },
    restartCount: 1,
  }),
);
const nodeItem = item(
  "E002",
  "node_condition",
  JSON.stringify({ node: "n", conditions: [{ type: "MemoryPressure", status: "True" }] }),
);

const boom = (name: RuleId): NamedRule => ({
  name,
  run: () => {
    throw new Error("boom");
  },
});

const replace = (name: RuleId): NamedRule[] => RULES.map((r) => (r.name === name ? boom(name) : r));
const failNote = (name: string) => `rule ${name} could not be evaluated`;

describe("classifyWith: per-rule isolation (Req 13.6 to 13.8)", () => {
  const input = bundle([oomItem, nodeItem]);

  it("with the real rules, matches classify and has no failure note", () => {
    const out = classifyWith(input, RULES);
    expect(out).toEqual(classify(input));
    expect(out.cannotEstablish.some((e) => e.endsWith("could not be evaluated"))).toBe(false);
  });

  it("keeps other rules' output and drops the throwing rule's claim", () => {
    const base = classify(input);
    expect(base.claims.map((c) => c.id)).toEqual(["oom", "node-memory"]);

    const out = classifyWith(input, replace("oom"));
    expect(out.claims).toEqual(base.claims.filter((c) => c.id !== "oom"));
    expect(out.claims.map((c) => c.id)).toEqual(["node-memory"]);
    expect(out.cannotEstablish).toContain(failNote("oom"));
    expect(out.verdict).not.toBe("OOM");
    expect(Findings.safeParse(out).success).toBe(true);
  });

  it("a throwing non-category rule leaves the verdict and other claims intact", () => {
    const out = classifyWith(input, replace("node-memory"));
    expect(out.verdict).toBe("OOM");
    expect(out.claims.map((c) => c.id)).toEqual(["oom"]);
    expect(out.cannotEstablish).toContain(failNote("node-memory"));
    expect(Findings.safeParse(out).success).toBe(true);
  });

  it("a throwing deleted rule drops its DELETED verdict candidate", () => {
    const deleted = bundle([], "pod_deleted");
    expect(classify(deleted).verdict).toBe("DELETED");

    const out = classifyWith(deleted, replace("deleted"));
    expect(out.verdict).toBe("UNKNOWN");
    expect(out.claims).toEqual([]);
    expect(out.cannotEstablish).toContain(failNote("deleted"));
    expect(Findings.safeParse(out).success).toBe(true);
  });

  it("every rule throwing yields UNKNOWN with one note per rule", () => {
    const out = classifyWith(
      input,
      RULES.map((r) => boom(r.name)),
    );
    expect(out.verdict).toBe("UNKNOWN");
    expect(out.claims).toEqual([]);
    for (const r of RULES) expect(out.cannotEstablish).toContain(failNote(r.name));
    expect(Findings.safeParse(out).success).toBe(true);
  });

  it("does not catch errors outside rules", () => {
    expect(() => classifyWith(input, [{ name: "oom", run: () => ({ claim: { id: "oom" } }) as never }])).toThrow();
  });
});

describe("classifyWith: valid bundles (Req 13.9)", () => {
  it("shows no could-not-be-evaluated note for a deeply frozen valid bundle", () => {
    const frozen = structuredClone(bundle([oomItem, nodeItem]));
    const deepFreeze = (v: unknown): void => {
      if (v !== null && typeof v === "object" && !Object.isFrozen(v)) {
        Object.freeze(v);
        Object.values(v).forEach(deepFreeze);
      }
    };
    deepFreeze(frozen);
    const out = classify(frozen);
    expect(out.cannotEstablish.some((e) => e.includes("could not be evaluated"))).toBe(false);
    expect(out.verdict).toBe("OOM");
  });

  it("shows no failure note for the captured fixtures", () => {
    const url = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
    const raw = JSON.parse(readFileSync(url, "utf8")) as EvidenceBundle;
    const out = classify(raw);
    expect(out.cannotEstablish.some((e) => e.endsWith("could not be evaluated"))).toBe(false);
  });
});

describe("public API (Req 13.10)", () => {
  it("exports only classify and Findings", () => {
    expect(Object.keys(publicApi).sort()).toEqual(["Findings", "classify"]);
  });
});
