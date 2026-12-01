import { describe, expect, it } from "vitest";
import { hashContent, parseBundle, verifyManifest, withoutEvidence, REMOVED_REASON } from "./index.js";
import { buildBundle, buildItem } from "./test-helpers.js";

const event = JSON.stringify({
  type: "Warning",
  reason: "Unhealthy",
  message: "Liveness probe failed",
  firstTimestamp: "2026-10-31T23:11:26Z",
  lastTimestamp: "2026-10-31T23:11:31Z",
  eventTime: null,
});

const sample = () =>
  buildBundle([buildItem("E001", "previous_logs", "hello\n"), buildItem("E002", "event", event), buildItem("E003", "pod_spec", "{}")]);

describe("hashContent", () => {
  it("matches known SHA-256 vectors", () => {
    expect(hashContent("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(hashContent("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("hashes UTF-8 bytes", () => {
    expect(hashContent("é")).toBe("4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c");
  });
});

describe("parseBundle", () => {
  it("returns typed data for a valid bundle", () => {
    const b = sample();
    const r = parseBundle(b);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual(b);
  });

  it("returns issues with path and message for an invalid bundle", () => {
    const r = parseBundle({ ...sample(), trigger: "boredom" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.issues.length).toBeGreaterThan(0);
      expect(r.issues[0]).toEqual({ path: "trigger", message: expect.any(String) });
    }
  });

  it.each([undefined, null, 0, "", "x", [], {}, () => 1, Symbol("s"), 10n])("does not throw on %s", (input) => {
    expect(parseBundle(input).success).toBe(false);
  });

  it("does not throw on a throwing getter or revoked proxy", () => {
    const hostile = {
      get schemaVersion(): string {
        throw new Error("boom");
      },
    };
    expect(parseBundle(hostile).success).toBe(false);
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(parseBundle(proxy).success).toBe(false);
  });

  it("rejects a manifest that does not map to the evidence", () => {
    const b = sample();
    b.manifest.entries.pop();
    expect(parseBundle(b).success).toBe(false);
  });
});

describe("verifyManifest", () => {
  it("passes for an untouched bundle", () => {
    expect(verifyManifest(sample())).toEqual({ ok: true });
  });

  it("reports a changed item", () => {
    const b = sample();
    b.evidence[0]!.content = "hellp\n";
    expect(verifyManifest(b)).toEqual({ ok: false, mismatches: [{ evidenceId: "E001", reason: "hash_mismatch" }] });
  });

  it("reports missing and unknown entries", () => {
    const b = sample();
    const dropped = b.manifest.entries.splice(1, 1)[0]!;
    b.manifest.entries.push({ evidenceId: "E009", sha256: dropped.sha256 });
    const r = verifyManifest(b);
    expect(r).toEqual({
      ok: false,
      mismatches: [
        { evidenceId: "E002", reason: "missing_entry" },
        { evidenceId: "E009", reason: "unknown_entry" },
      ],
    });
  });
});

describe("withoutEvidence", () => {
  it("removes the item and its manifest entry and records the removal", () => {
    const b = sample();
    const r = withoutEvidence(b, "E002");
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.evidence.map((e) => e.id)).toEqual(["E001", "E003"]);
    expect(r.data.manifest.entries.map((e) => e.evidenceId)).toEqual(["E001", "E003"]);
    expect(r.data.missingEvidence).toEqual([{ kind: "event", reason: REMOVED_REASON }]);
    expect(REMOVED_REASON).toBe("removed in Evidence Challenge");
  });

  it("leaves other fields unchanged and does not renumber", () => {
    const b = sample();
    const r = withoutEvidence(b, "E001");
    if (!r.success) throw new Error("expected success");
    const { evidence: _e, manifest: _m, missingEvidence: _x, ...rest } = r.data;
    const { evidence: _e2, manifest: _m2, missingEvidence: _x2, ...before } = b;
    expect(rest).toEqual(before);
    expect(r.data.evidence[0]?.id).toBe("E002");
  });

  it("does not mutate its input", () => {
    const b = sample();
    const snapshot = structuredClone(b);
    withoutEvidence(b, "E002");
    expect(b).toEqual(snapshot);
  });

  it("appends after existing missingEvidence entries", () => {
    const b = buildBundle([buildItem("E001", "pod_spec", "{}")], { missingEvidence: [{ kind: "rollout", reason: "none" }] });
    const r = withoutEvidence(b, "E001");
    if (!r.success) throw new Error("expected success");
    expect(r.data.missingEvidence.map((m) => m.kind)).toEqual(["rollout", "pod_spec"]);
  });

  it("produces a bundle that passes parseBundle and verifyManifest", () => {
    const r = withoutEvidence(sample(), "E002");
    if (!r.success) throw new Error("expected success");
    const parsed = parseBundle(r.data);
    expect(parsed.success).toBe(true);
    expect(verifyManifest(r.data)).toEqual({ ok: true });
  });

  it("keeps an image_pull_failure bundle valid after removing a captured status", () => {
    const b = buildBundle([buildItem("E001", "container_status", "{}"), buildItem("E002", "pod_spec", "{}")], {
      trigger: "image_pull_failure",
      missingEvidence: [
        { kind: "previous_logs", reason: "never started" },
        { kind: "current_logs", reason: "never started" },
      ],
    });
    expect(parseBundle(b).success).toBe(true);
    const r = withoutEvidence(b, "E001");
    if (!r.success) throw new Error("expected success");
    expect(parseBundle(r.data).success).toBe(true);
  });

  it("returns a failure result for an unknown ID", () => {
    const b = sample();
    const snapshot = structuredClone(b);
    const r = withoutEvidence(b, "E999");
    expect(r).toEqual({ success: false, issues: [{ path: "evidenceId", message: "No evidence item with id E999" }] });
    expect(b).toEqual(snapshot);
  });

  it("fails when the same ID is removed twice", () => {
    const first = withoutEvidence(sample(), "E002");
    if (!first.success) throw new Error("expected success");
    expect(withoutEvidence(first.data, "E002").success).toBe(false);
  });

  it("can remove every item", () => {
    let current = sample();
    for (const id of ["E003", "E001", "E002"]) {
      const r = withoutEvidence(current, id);
      if (!r.success) throw new Error("expected success");
      current = r.data;
      expect(parseBundle(current).success).toBe(true);
    }
    expect(current.evidence).toEqual([]);
    expect(current.manifest.entries).toEqual([]);
    expect(current.missingEvidence).toHaveLength(3);
  });
});
