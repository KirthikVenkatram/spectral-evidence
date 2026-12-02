import { REMOVED_REASON, parseBundle, validateCitations, withoutEvidence, type EvidenceBundle } from "@spectral/schema";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classify } from "./classify.js";
import { Findings } from "./findings.js";

type Item = EvidenceBundle["evidence"][number];
type Missing = EvidenceBundle["missingEvidence"][number];

const item = (id: string, kind: Item["kind"], content: string): Item => ({
  id,
  kind,
  source: "src",
  capturedAt: "2026-10-31T23:12:10Z",
  timing: "unknown",
  content,
});

function bundle(
  evidence: Item[],
  missingEvidence: Missing[] = [],
  trigger: EvidenceBundle["trigger"] = "container_terminated",
): EvidenceBundle {
  return {
    schemaVersion: "1.0.0",
    bundleId: "test-bundle",
    collectedAt: "2026-10-31T23:12:15Z",
    cluster: "kind-spectral",
    namespace: "haunted",
    pod: { name: "p", uid: "u", node: "n", labels: { run: "p" }, ownerReferences: [] },
    trigger,
    evidence,
    missingEvidence,
    manifest: { algorithm: "sha256", entries: [] },
    redaction: { rulesVersion: "0.0.0", redactedCount: 0 },
  } as EvidenceBundle;
}

const miss = (kind: string, reason: string): Missing => ({ kind, reason }) as Missing;

const terminated = (reason: string | null, exitCode: number) =>
  JSON.stringify({
    name: "c",
    state: { terminated: { exitCode, ...(reason ? { reason } : {}) } },
    restartCount: 1,
  });

const nodeCond = (status: "True" | "False") =>
  JSON.stringify({ node: "n", conditions: [{ type: "MemoryPressure", status }] });

const imageWaiting = JSON.stringify({
  name: "c",
  state: { waiting: { reason: "ErrImagePull" } },
  restartCount: 0,
});

function loadFixture(): unknown {
  const url = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
  return JSON.parse(readFileSync(url, "utf8"));
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as object)) deepFreeze(v);
  }
  return value;
}

describe("classify: empty bundle (Req 13.4)", () => {
  it("returns UNKNOWN with no claims and an empty cannotEstablish", () => {
    const out = classify(bundle([]));
    expect(out).toEqual({ verdict: "UNKNOWN", claims: [], cannotEstablish: [] });
    expect(Findings.safeParse(out).success).toBe(true);
  });

  it("builds cannotEstablish from missingEvidence, formatted, deduplicated and sorted", () => {
    const out = classify(
      bundle([], [
        miss("rollout", "no rollout permission"),
        miss("event", "events expired"),
        miss("event", "events expired"),
        miss("neighbor_pod", "ignored"),
      ]),
    );
    expect(out.verdict).toBe("UNKNOWN");
    expect(out.claims).toEqual([]);
    expect(out.cannotEstablish).toEqual(["event: events expired", "rollout: no rollout permission"]);
  });

  it("includes Challenge_Removal records and deleted-pod gaps", () => {
    const out = classify(bundle([], [miss("event", REMOVED_REASON)], "pod_deleted"));
    expect(out.cannotEstablish).toContain(`event: ${REMOVED_REASON}`);
    expect(out.cannotEstablish.length).toBeGreaterThan(1);
  });
});

describe("classify: claim ordering (Req 1.6)", () => {
  it("orders by level, then by id, not by id alone", () => {
    const out = classify(
      bundle([
        item("E001", "container_status", terminated("OOMKilled", 137)),
        item("E002", "node_condition", nodeCond("True")),
      ]),
    );
    // node-memory (probable) sorts before oom by id, but oom (confirmed) must come first.
    expect(out.claims.map((c) => [c.id, c.level])).toEqual([
      ["oom", "confirmed"],
      ["node-memory", "probable"],
    ]);
  });

  it("orders claims of equal level by ascending id", () => {
    const out = classify(
      bundle([
        item("E001", "container_status", terminated("OOMKilled", 137)),
        item("E002", "container_status", imageWaiting),
        item("E003", "node_condition", nodeCond("False")),
      ]),
    );
    expect(out.claims.map((c) => c.id)).toEqual(["image", "node-memory", "oom"]);
    expect(out.claims.every((c) => c.level === "confirmed")).toBe(true);
  });

  it("returns the same order regardless of evidence order", () => {
    const evidence = [
      item("E001", "container_status", terminated("OOMKilled", 137)),
      item("E002", "container_status", imageWaiting),
      item("E003", "node_condition", nodeCond("True")),
    ];
    const a = classify(bundle(evidence));
    const b = classify(bundle([...evidence].reverse()));
    expect(b).toEqual(a);
  });
});

describe("classify: non-mutation (Req 1.7)", () => {
  it("classifies a deeply frozen bundle without mutating it", () => {
    const input = bundle(
      [
        item("E001", "container_status", terminated("OOMKilled", 137)),
        item("E002", "node_condition", nodeCond("False")),
      ],
      [miss("rollout", "none")],
    );
    const snapshot = structuredClone(input);
    deepFreeze(input);
    const out = classify(input);
    // A mutation attempt on a frozen object would throw inside its rule and show up
    // as a "rule <name> could not be evaluated" note. None may appear.
    expect(out.cannotEstablish.some((e) => e.includes("could not be evaluated"))).toBe(false);
    expect(out.verdict).toBe("OOM");
    expect(out.claims.map((c) => c.id)).toEqual(["node-memory", "oom"]);
    expect(input).toEqual(snapshot);
  });

  it("does not share citation objects with the input", () => {
    const input = bundle([item("E001", "container_status", terminated("OOMKilled", 137))]);
    const a = classify(input);
    a.claims[0]!.citations[0]!.quote = "tampered";
    expect(classify(input).claims[0]!.citations[0]!.quote).toBe("OOMKilled");
  });
});

describe("classify: malformed content tolerance (Req 13.1, 13.3)", () => {
  const garbage = ["not json", "", "null", "[]", "42", '"str"', "{}", '{"conditions":"x"}', '{"state":5}', "{"];
  const kinds: Item["kind"][] = [
    "container_status",
    "event",
    "rollout",
    "node_condition",
    "current_logs",
    "previous_logs",
    "pod_spec",
  ];

  it("does not throw and yields UNKNOWN with no claims for garbage content in every kind", () => {
    const evidence = kinds.flatMap((kind, i) =>
      garbage.map((content, j) => item(`E${String(i * 100 + j + 1).padStart(3, "0")}`, kind, content)),
    );
    const out = classify(bundle(evidence));
    expect(out.verdict).toBe("UNKNOWN");
    expect(out.claims).toEqual([]);
    expect(Findings.safeParse(out).success).toBe(true);
  });

  it("skips malformed items and still uses well-formed ones", () => {
    const input = bundle([
      item("E001", "container_status", "not json"),
      item("E002", "node_condition", "{"),
      item("E003", "container_status", terminated("OOMKilled", 137)),
    ]);
    const out = classify(input);
    expect(out.verdict).toBe("OOM");
    expect(out.claims.map((c) => c.id)).toEqual(["oom"]);
    expect(out.claims[0]!.citations[0]!.evidenceId).toBe("E003");
    expect(validateCitations(input, out.claims)).toEqual({ ok: true });
  });

  it("tolerates a bundle that passes parseBundle with malformed content", () => {
    const parsed = parseBundle(loadFixture());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const damaged = structuredClone(parsed.data);
    for (const it of damaged.evidence) it.content = "{{{";
    const out = classify(damaged);
    expect(out.verdict).toBe("UNKNOWN");
    expect(out.claims).toEqual([]);
  });

  it("survives a challenged bundle", () => {
    const parsed = parseBundle(loadFixture());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(classify(parsed.data).claims.map((c) => c.id)).toContain("oom");
    const r = withoutEvidence(parsed.data, "E001");
    expect(r.success).toBe(true);
    if (r.success) {
      const out = classify(r.data);
      expect(out.claims.map((c) => c.id)).not.toContain("oom");
      expect(out.cannotEstablish).toContain(`container_status: ${REMOVED_REASON}`);
    }
  });
});
