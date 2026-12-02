import { parseBundle, validateCitations, withoutEvidence, type EvidenceBundle } from "@spectral/schema";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classify } from "./classify.js";
import type { Findings } from "./findings.js";

const NAMES = [
  "grimstone-payments-worker",
  "grimstone-deleted-pod",
  "probe-ghost",
  "image-ghost",
  "oom-ghost",
] as const;

function load(name: string): EvidenceBundle {
  const url = new URL(`../../../fixtures/captured/${name}.json`, import.meta.url);
  const parsed = parseBundle(JSON.parse(readFileSync(url, "utf8")));
  if (!parsed.success) {
    throw new Error(`fixture ${name} does not parse: ${JSON.stringify(parsed.issues)}`);
  }
  return parsed.data;
}

function without(bundle: EvidenceBundle, ...ids: string[]): EvidenceBundle {
  let current = bundle;
  for (const id of ids) {
    const result = withoutEvidence(current, id);
    if (!result.success) throw new Error(`cannot remove ${id}: ${JSON.stringify(result.issues)}`);
    current = result.data;
  }
  return current;
}

const DECOY = "payments-worker-df9bb4dff";
const claimOf = (f: Findings, id: string) => f.claims.find((c) => c.id === id);
const citedIds = (f: Findings, id: string) => [...new Set((claimOf(f, id)?.citations ?? []).map((c) => c.evidenceId))].sort();
const quotes = (f: Findings, id: string) => (claimOf(f, id)?.citations ?? []).map((c) => c.quote).join("\n");
const noOwnershipNote = (f: Findings) => !f.cannotEstablish.some((e) => e.includes("ownership"));
const hasEntry = (f: Findings, kind: string) => f.cannotEstablish.some((e) => e.startsWith(`${kind}:`));

describe("fixture bundles (Req 16)", () => {
  it.each(NAMES)("%s parses with parseBundle (16.8)", (name) => {
    expect(() => load(name)).not.toThrow();
  });

  it.each(NAMES)("%s: every claim passes the Citation_Validator (16.7)", (name) => {
    const bundle = load(name);
    expect(validateCitations(bundle, classify(bundle).claims)).toEqual({ ok: true });
  });

  it("grimstone-payments-worker (16.1)", () => {
    const f = classify(load("grimstone-payments-worker"));
    expect(f.verdict).toBe("OOM");
    expect(claimOf(f, "oom")?.level).toBe("confirmed");
    expect(claimOf(f, "rollout")?.level).toBe("probable");
    expect(claimOf(f, "rollout")?.text).toBe("failures followed release v2.4.0 within 33 seconds");
    expect(citedIds(f, "rollout")).toEqual(["E001", "E006", "E007", "E009"]);
    expect(quotes(f, "rollout")).toContain("payments-worker-744897fb67");
    expect(quotes(f, "rollout")).not.toContain(DECOY);
    expect(claimOf(f, "node-memory")?.level).toBe("confirmed");
    expect(citedIds(f, "node-memory")).toEqual(["E010"]);
    const nodeMemoryQuotes = (claimOf(f, "node-memory")?.citations ?? []).map((c) => c.quote);
    expect(nodeMemoryQuotes).toHaveLength(1);
    expect(nodeMemoryQuotes[0]).toContain("MemoryPressure");
    expect(nodeMemoryQuotes[0]).toContain('"status": "False"');
    expect(quotes(f, "node-memory")).toContain("MemoryPressure");
    expect(claimOf(f, "probe")).toBeUndefined();
    expect(hasEntry(f, "current_logs")).toBe(true);
    expect(hasEntry(f, "previous_logs")).toBe(true);
    expect(noOwnershipNote(f)).toBe(true);
  });

  it("grimstone-deleted-pod (16.2)", () => {
    const f = classify(load("grimstone-deleted-pod"));
    expect(f.verdict).toBe("DELETED");
    expect(claimOf(f, "oom")).toBeUndefined();
    expect(claimOf(f, "rollout")?.level).toBe("probable");
    expect(claimOf(f, "rollout")?.text).toBe("failures followed release v2.4.0 within 0 seconds");
    expect(citedIds(f, "rollout")).toEqual(["E005", "E006", "E007"]);
    expect(quotes(f, "rollout")).toContain("payments-worker-744897fb67");
    expect(quotes(f, "rollout")).not.toContain(DECOY);
    expect(noOwnershipNote(f)).toBe(true);
    for (const kind of ["container_status", "current_logs", "previous_logs", "pod_spec", "node_condition"]) {
      expect(hasEntry(f, kind), kind).toBe(true);
    }
  });

  it("probe-ghost (16.3)", () => {
    const f = classify(load("probe-ghost"));
    expect(f.verdict).toBe("PROBE");
    expect(claimOf(f, "probe")?.level).toBe("confirmed");
    expect(claimOf(f, "rollout")).toBeUndefined();
    expect(hasEntry(f, "rollout")).toBe(true);
  });

  it("probe-ghost without the Unhealthy and Killing events (16.4)", () => {
    const f = classify(without(load("probe-ghost"), "E008", "E009"));
    const probe = claimOf(f, "probe");
    expect(f.verdict).toBe("PROBE");
    expect(probe?.level).toBe("probable");
    expect(probe?.citations.length).toBeGreaterThan(0);
    expect(probe?.citations.every((c) => c.quote.includes("kube-probe"))).toBe(true);
    expect(citedIds(f, "probe")).toEqual(["E002"]);
  });

  it("image-ghost (16.5)", () => {
    const f = classify(load("image-ghost"));
    expect(f.verdict).toBe("IMAGE");
    expect(claimOf(f, "image")?.level).toBe("confirmed");
  });

  it("oom-ghost (16.6)", () => {
    const f = classify(load("oom-ghost"));
    expect(f.verdict).toBe("OOM");
    expect(claimOf(f, "oom")?.level).toBe("confirmed");
  });

  it("grimstone-deleted-pod without E006 (16.9)", () => {
    const f = classify(without(load("grimstone-deleted-pod"), "E006"));
    expect(f.verdict).toBe("DELETED");
    const rollout = claimOf(f, "rollout");
    expect(rollout?.level).toBe("probable");
    expect(rollout?.text).toBe("failures followed release v2.4.0 within 0 seconds");
    expect(citedIds(f, "rollout")).toEqual(["E005", "E007"]);
    expect(quotes(f, "rollout")).not.toContain(DECOY);
    expect(noOwnershipNote(f)).toBe(true);
  });

  it("grimstone-payments-worker without E006 (16.10)", () => {
    const f = classify(without(load("grimstone-payments-worker"), "E006"));
    const rollout = claimOf(f, "rollout");
    expect(rollout?.level).toBe("probable");
    expect(rollout?.text).toBe("failures followed release v2.4.0 within 35 seconds");
    expect(citedIds(f, "rollout")).toEqual(["E001", "E007", "E009"]);
    expect(quotes(f, "rollout")).not.toContain(DECOY);
    expect(noOwnershipNote(f)).toBe(true);
  });

  it("grimstone-deleted-pod without E005 (16.11)", () => {
    const f = classify(without(load("grimstone-deleted-pod"), "E005"));
    const rollout = claimOf(f, "rollout");
    expect(rollout?.level).toBe("probable");
    expect(rollout?.text).toBe("failures followed release v2.4.0 within 2 seconds");
    expect(citedIds(f, "rollout")).toEqual(["E006", "E007"]);
    expect(quotes(f, "rollout")).not.toContain(DECOY);
    expect(noOwnershipNote(f)).toBe(true);
  });

  it("grimstone-deleted-pod without E005 and E006 (16.12)", () => {
    const f = classify(without(load("grimstone-deleted-pod"), "E005", "E006"));
    expect(claimOf(f, "rollout")).toBeUndefined();
    expect(noOwnershipNote(f)).toBe(true);
  });
});
