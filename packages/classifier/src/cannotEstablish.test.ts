import { REMOVED_REASON, withoutEvidence, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { buildCannotEstablish, NO_CHANGE_CAUSE_ENTRY, OWNERSHIP_UNESTABLISHED_ENTRY } from "./cannotEstablish.js";

type Item = EvidenceBundle["evidence"][number];
type Missing = EvidenceBundle["missingEvidence"][number];

const item = (id: string, kind: Item["kind"], content = "x"): Item => ({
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

describe("buildCannotEstablish: missingEvidence entries (Req 11.1, 11.2)", () => {
  it("formats allow-listed records as '<kind>: <reason>' with the reason unchanged", () => {
    const reason = "  Odd: reason, with  spacing & punctuation! ";
    const b = bundle([], [miss("previous_logs", reason)]);
    expect(buildCannotEstablish(b)).toEqual([`previous_logs: ${reason}`]);
  });

  it.each(["container_status", "event", "previous_logs", "current_logs", "rollout", "node_condition"])(
    "lists kind %s",
    (kind) => {
      expect(buildCannotEstablish(bundle([], [miss(kind, "gone")]))).toEqual([`${kind}: gone`]);
    },
  );

  it("never lists neighbor_pod, for any trigger (Req 11.6)", () => {
    for (const trigger of ["container_terminated", "pod_deleted"] as const) {
      const out = buildCannotEstablish(bundle([item("E001", "container_status")], [miss("neighbor_pod", "n")], trigger));
      expect(out.some((e) => e.startsWith("neighbor_pod"))).toBe(false);
    }
  });

  it("excludes pod_spec records when the trigger is not pod_deleted (Req 11.6)", () => {
    const out = buildCannotEstablish(bundle([], [miss("pod_spec", "denied")]));
    expect(out).toEqual([]);
  });

  it("includes pod_spec records when the trigger is pod_deleted (Req 11.1)", () => {
    const b = bundle(
      [item("E001", "pod_spec"), item("E002", "container_status"), item("E003", "previous_logs"), item("E004", "current_logs")],
      [miss("pod_spec", "denied")],
      "pod_deleted",
    );
    expect(buildCannotEstablish(b)).toEqual(["pod_spec: denied"]);
  });
});

describe("buildCannotEstablish: Challenge_Removal (Req 11.3)", () => {
  it("lists a removed item under the same '<kind>: <reason>' format", () => {
    const b = bundle([item("E001", "container_status"), item("E002", "event")]);
    const r = withoutEvidence(b, "E002");
    if (!r.success) throw new Error("expected success");
    expect(buildCannotEstablish(r.data)).toEqual([`event: ${REMOVED_REASON}`]);
  });

  it("omits a removed pod_spec item when the pod is not deleted", () => {
    const r = withoutEvidence(bundle([item("E001", "pod_spec")]), "E001");
    if (!r.success) throw new Error("expected success");
    expect(buildCannotEstablish(r.data)).toEqual([]);
  });

  it("omits a removed neighbor_pod item", () => {
    const r = withoutEvidence(bundle([item("E001", "neighbor_pod")]), "E001");
    if (!r.success) throw new Error("expected success");
    expect(buildCannotEstablish(r.data)).toEqual([]);
  });
});

describe("buildCannotEstablish: deleted pod gaps (Req 10.2, 10.3)", () => {
  it("lists every missing kind plus the termination-reason entry for an empty deleted bundle", () => {
    const out = buildCannotEstablish(bundle([], [], "pod_deleted"));
    expect(out).toEqual([
      "container_status: cannot be established without container evidence",
      "container_status: termination reason and exit code cannot be established",
      "current_logs: cannot be established without container evidence",
      "pod_spec: cannot be established without container evidence",
      "previous_logs: cannot be established without container evidence",
    ]);
  });

  it("lists only the kinds that have no evidence item", () => {
    const b = bundle([item("E001", "container_status"), item("E002", "pod_spec")], [], "pod_deleted");
    expect(buildCannotEstablish(b)).toEqual([
      "current_logs: cannot be established without container evidence",
      "previous_logs: cannot be established without container evidence",
    ]);
  });

  it("omits the termination entry when a container_status item exists (Req 10.3)", () => {
    const b = bundle([item("E001", "container_status")], [], "pod_deleted");
    expect(buildCannotEstablish(b).some((e) => e.includes("termination reason"))).toBe(false);
  });

  it("adds no deleted-pod gaps for other triggers", () => {
    expect(buildCannotEstablish(bundle([], [], "container_terminated"))).toEqual([]);
  });

  it("combines a Challenge_Removal with the gap entries for the removed kind", () => {
    const b = bundle([item("E001", "container_status"), item("E002", "previous_logs"), item("E003", "current_logs"), item("E004", "pod_spec")], [], "pod_deleted");
    const r = withoutEvidence(b, "E001");
    if (!r.success) throw new Error("expected success");
    const out = buildCannotEstablish(r.data);
    expect(out).toContain(`container_status: ${REMOVED_REASON}`);
    expect(out).toContain("container_status: cannot be established without container evidence");
    expect(out).toContain("container_status: termination reason and exit code cannot be established");
  });
});

describe("buildCannotEstablish: noChangeCause option", () => {
  it("adds the rollout entry only when requested", () => {
    const b = bundle([]);
    expect(buildCannotEstablish(b, { notes: [NO_CHANGE_CAUSE_ENTRY] })).toEqual([NO_CHANGE_CAUSE_ENTRY]);
    expect(buildCannotEstablish(b, { notes: [] })).toEqual([]);
  });
});

describe("buildCannotEstablish: ownershipUnestablished option (Req 8.14)", () => {
  it("adds the exact ownership entry only when requested", () => {
    const b = bundle([]);
    expect(OWNERSHIP_UNESTABLISHED_ENTRY).toBe("rollout ownership could not be established");
    expect(buildCannotEstablish(b, { notes: [OWNERSHIP_UNESTABLISHED_ENTRY] })).toEqual([OWNERSHIP_UNESTABLISHED_ENTRY]);
    expect(buildCannotEstablish(b, { failedRules: ["oom"] })).toEqual(["rule oom could not be evaluated"]);
  });

  it("combines with noChangeCause in sorted order", () => {
    const out = buildCannotEstablish(bundle([]), { notes: [NO_CHANGE_CAUSE_ENTRY, OWNERSHIP_UNESTABLISHED_ENTRY] });
    expect(out).toEqual([OWNERSHIP_UNESTABLISHED_ENTRY, NO_CHANGE_CAUSE_ENTRY]);
  });
});

describe("buildCannotEstablish: dedupe, sort, empty (Req 11.4, 11.5)", () => {
  it("removes duplicate entries", () => {
    const b = bundle([], [miss("event", "same"), miss("event", "same"), miss("event", "other")]);
    expect(buildCannotEstablish(b)).toEqual(["event: other", "event: same"]);
  });

  it("dedupes a record that equals a generated gap entry", () => {
    const b = bundle(
      [],
      [miss("previous_logs", "cannot be established without container evidence")],
      "pod_deleted",
    );
    const out = buildCannotEstablish(b);
    expect(out.filter((e) => e === "previous_logs: cannot be established without container evidence")).toHaveLength(1);
  });

  it("sorts in ascending code-unit order, not locale order", () => {
    const b = bundle([], [miss("rollout", "b"), miss("event", "a"), miss("event", "B"), miss("event", "_"), miss("event", "z")]);
    const out = buildCannotEstablish(b);
    expect(out).toEqual(["event: B", "event: _", "event: a", "event: z", "rollout: b"]);
    expect(out).toEqual([...out].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
  });

  it("returns an empty array with no records and no gaps", () => {
    expect(buildCannotEstablish(bundle([item("E001", "container_status")]))).toEqual([]);
  });

  it("does not mutate the bundle", () => {
    const b = bundle([], [miss("rollout", "b"), miss("event", "a")], "pod_deleted");
    const snapshot = structuredClone(b);
    buildCannotEstablish(b);
    expect(b).toEqual(snapshot);
  });
});
