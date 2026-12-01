import { describe, expect, it } from "vitest";
import { EvidenceBundle } from "./bundle.js";

const HASH = "a".repeat(64);

const item = (id: string, kind: string, content = "x") => ({
  id,
  kind,
  source: "src",
  capturedAt: "2026-10-31T23:12:10Z",
  timing: "unknown",
  content,
});

const event = (reason: string, message: string) =>
  JSON.stringify({
    type: "Warning",
    reason,
    message,
    firstTimestamp: "2026-10-31T23:11:26Z",
    lastTimestamp: "2026-10-31T23:11:31Z",
    eventTime: null,
  });

type Item = ReturnType<typeof item>;

function bundle(over: Record<string, unknown> = {}, evidence: Item[] = [item("E001", "pod_spec")]) {
  return {
    schemaVersion: "1.0.0",
    bundleId: "b-1",
    collectedAt: "2026-10-31T23:12:15Z",
    cluster: "kind-spectral",
    namespace: "haunted",
    pod: { name: "p", uid: "u", node: "n", labels: { run: "p" }, ownerReferences: [] },
    trigger: "container_terminated",
    evidence,
    missingEvidence: [],
    manifest: { algorithm: "sha256", entries: evidence.map((e) => ({ evidenceId: e.id, sha256: HASH })) },
    redaction: { rulesVersion: "0.0.0", redactedCount: 0 },
    ...over,
  };
}

const ok = (b: unknown) => EvidenceBundle.safeParse(b).success;

describe("EvidenceBundle structure", () => {
  it("accepts a minimal valid bundle", () => {
    expect(ok(bundle())).toBe(true);
  });

  it("accepts a null node and owner references", () => {
    const pod = {
      name: "p",
      uid: "u",
      node: null,
      labels: {},
      ownerReferences: [{ apiVersion: "apps/v1", kind: "ReplicaSet", name: "rs", uid: "r" }],
    };
    expect(ok(bundle({ pod }))).toBe(true);
  });

  it("rejects a wrong schema version, trigger and non-UTC collectedAt", () => {
    expect(ok(bundle({ schemaVersion: "2.0.0" }))).toBe(false);
    expect(ok(bundle({ trigger: "boredom" }))).toBe(false);
    expect(ok(bundle({ collectedAt: "yesterday" }))).toBe(false);
  });

  it("rejects unknown keys at every level", () => {
    expect(ok(bundle({ extra: 1 }))).toBe(false);
    expect(ok(bundle({ pod: { ...bundle().pod, extra: 1 } }))).toBe(false);
    expect(ok(bundle({ manifest: { ...bundle().manifest, extra: 1 } }))).toBe(false);
    expect(ok(bundle({ redaction: { ...bundle().redaction, extra: 1 } }))).toBe(false);
  });

  it("rejects a bad manifest algorithm, hash and redaction count", () => {
    expect(ok(bundle({ manifest: { algorithm: "md5", entries: [] } }))).toBe(false);
    const bad = { algorithm: "sha256", entries: [{ evidenceId: "E001", sha256: "ABC" }] };
    expect(ok(bundle({ manifest: bad }))).toBe(false);
    expect(ok(bundle({ redaction: { rulesVersion: "1", redactedCount: -1 } }))).toBe(false);
    expect(ok(bundle({ redaction: { rulesVersion: "1", redactedCount: 1.5 } }))).toBe(false);
  });

  it("requires missingEvidence to be present", () => {
    const b: Record<string, unknown> = bundle();
    delete b["missingEvidence"];
    expect(ok(b)).toBe(false);
  });
});

describe("EvidenceBundle cross-field rules", () => {
  it("rejects duplicate evidence IDs", () => {
    const evidence = [item("E001", "pod_spec"), item("E001", "rollout")];
    const b = bundle({ manifest: { algorithm: "sha256", entries: [{ evidenceId: "E001", sha256: HASH }] } }, evidence);
    expect(ok(b)).toBe(false);
  });

  it("rejects a manifest missing an entry, with an extra entry or with a duplicate entry", () => {
    const evidence = [item("E001", "pod_spec"), item("E002", "rollout")];
    const entry = (id: string) => ({ evidenceId: id, sha256: HASH });
    const m = (entries: unknown[]) => ({ algorithm: "sha256", entries });
    expect(ok(bundle({ manifest: m([entry("E001")]) }, evidence))).toBe(false);
    expect(ok(bundle({ manifest: m([entry("E001"), entry("E002"), entry("E003")]) }, evidence))).toBe(false);
    expect(ok(bundle({ manifest: m([entry("E001"), entry("E002"), entry("E002")]) }, evidence))).toBe(false);
    expect(ok(bundle({ manifest: m([entry("E001"), entry("E002")]) }, evidence))).toBe(true);
  });

  it("accepts a bundle with no evidence and a matching empty manifest", () => {
    expect(ok(bundle({ manifest: { algorithm: "sha256", entries: [] } }, []))).toBe(true);
  });

  it("requires no particular evidence kind for non-image-pull triggers", () => {
    for (const trigger of ["container_terminated", "pod_deleted", "pod_failed"]) {
      expect(ok(bundle({ trigger, manifest: { algorithm: "sha256", entries: [] } }, [])), trigger).toBe(true);
    }
  });

  it("validates event content inside a bundle", () => {
    const bad = item("E001", "event", event("Unhealthy", "x").replace("2026-10-31T23:11:26Z", "5m"));
    expect(ok(bundle({}, [bad]))).toBe(false);
  });
});

describe("image_pull_failure", () => {
  const events = [item("E001", "event", event("Failed", "ErrImagePull")), item("E002", "pod_spec")];
  const missing = (kinds: string[]) => kinds.map((kind) => ({ kind, reason: "Container never started" }));

  it("is valid with no status or logs when all three kinds are recorded missing", () => {
    const b = bundle(
      { trigger: "image_pull_failure", missingEvidence: missing(["container_status", "previous_logs", "current_logs"]) },
      events,
    );
    expect(ok(b)).toBe(true);
  });

  it.each(["container_status", "previous_logs", "current_logs"])("is invalid when %s is unrecorded", (omit) => {
    const kinds = ["container_status", "previous_logs", "current_logs"].filter((k) => k !== omit);
    expect(ok(bundle({ trigger: "image_pull_failure", missingEvidence: missing(kinds) }, events))).toBe(false);
  });

  it("is valid when a kind is captured instead of recorded missing", () => {
    const withStatus = [...events, item("E003", "container_status")];
    const b = bundle({ trigger: "image_pull_failure", missingEvidence: missing(["previous_logs", "current_logs"]) }, withStatus);
    expect(ok(b)).toBe(true);
  });
});

describe("cause only in events", () => {
  it("accepts clean-shutdown logs with the cause appearing only in events", () => {
    const evidence = [
      item("E001", "previous_logs", "[notice] 1#1: signal 3 (SIGQUIT) received, shutting down\n[notice] 1#1: exit\n"),
      item("E002", "event", event("Unhealthy", "Liveness probe failed: HTTP probe failed with statuscode: 404")),
      item("E003", "event", event("Killing", "Container web failed liveness probe, will be restarted")),
    ];
    expect(ok(bundle({}, evidence))).toBe(true);
  });

  it("accepts a bundle that holds only events", () => {
    const evidence = [item("E001", "event", event("Killing", "Container web failed liveness probe"))];
    expect(ok(bundle({}, evidence))).toBe(true);
  });
});
