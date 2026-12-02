import { SCHEMA_VERSION, hashContent, parseBundle, verifyManifest } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { EventContentError, buildBundle, type AssembleInput } from "./assemble.js";
import { fakeAwsKey } from "./fake-secrets.js";
import { REDACTION_RULES_VERSION } from "./redact.js";

const AWS_KEY = fakeAwsKey();
const TS = "2026-10-31T23:11:21Z";

function eventContent(message: string): string {
  return JSON.stringify({
    type: "Warning",
    reason: "Failed",
    message,
    firstTimestamp: TS,
    lastTimestamp: TS,
    eventTime: null,
  });
}

function makeInput(overrides: Partial<AssembleInput> = {}): AssembleInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    bundleId: "bundle-1",
    collectedAt: TS,
    cluster: "kind-test",
    namespace: "crypt",
    pod: { name: "ghost-1", uid: "uid-1", node: "node-1", labels: { app: "ghost" }, ownerReferences: [] },
    trigger: "container_terminated",
    rawEvidence: [
      {
        kind: "container_status",
        source: "pods/ghost-1 status.containerStatuses",
        capturedAt: TS,
        timing: "after_termination",
        content: '{"name":"app","restartCount":3}',
      },
      {
        kind: "current_logs",
        source: "pods/ghost-1/log container=app",
        capturedAt: TS,
        timing: "after_termination",
        content: `starting\nauth failed password=hunter2 key ${AWS_KEY}\n`,
      },
      {
        kind: "event",
        source: "events involvedObject.name=ghost-1",
        capturedAt: TS,
        timing: "after_termination",
        content: eventContent(`Bearer abc.def-123 rejected`),
      },
    ],
    missingEvidence: [{ kind: "previous_logs", reason: `logs unavailable: token=sekrit99 for container app` }],
    ...overrides,
  };
}

describe("buildBundle", () => {
  it("assigns sequential IDs in capture order", () => {
    const { bundle } = buildBundle(makeInput());
    expect(bundle.evidence.map((e) => e.id)).toEqual(["E001", "E002", "E003"]);
    expect(bundle.evidence.map((e) => e.kind)).toEqual(["container_status", "current_logs", "event"]);
  });

  it("computes manifest hashes over the redacted content", () => {
    const { bundle } = buildBundle(makeInput());
    expect(bundle.manifest.algorithm).toBe("sha256");
    expect(bundle.manifest.entries).toHaveLength(bundle.evidence.length);
    bundle.evidence.forEach((item, i) => {
      expect(bundle.manifest.entries[i]).toEqual({ evidenceId: item.id, sha256: hashContent(item.content) });
    });
  });

  it("redacts secrets in logs, events and missing-evidence reasons and counts them", () => {
    const { bundle, redactedCount } = buildBundle(makeInput());
    const text = JSON.stringify(bundle.evidence) + JSON.stringify(bundle.missingEvidence);
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain(AWS_KEY);
    expect(text).not.toContain("sekrit99");
    expect(text).not.toContain("abc.def-123");
    expect(redactedCount).toBe(4);
    expect(bundle.redaction).toEqual({ rulesVersion: REDACTION_RULES_VERSION, redactedCount: 4 });
    expect(bundle.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it("keeps event content valid JSON after redaction", () => {
    const { bundle } = buildBundle(makeInput());
    const parsed = JSON.parse(bundle.evidence[2]!.content) as { message: string };
    expect(parsed.message).toContain("[REDACTED:bearer_token]");
  });

  it("throws EventContentError when event content is not JSON", () => {
    const input = makeInput();
    input.rawEvidence.push({
      kind: "event",
      source: "events",
      capturedAt: TS,
      timing: "unknown",
      content: `not json password=topsecret1`,
    });
    let error: unknown;
    try {
      buildBundle(input);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(EventContentError);
    expect((error as Error).message).not.toContain("topsecret1");
  });

  it("produces a bundle that passes parseBundle and verifyManifest", () => {
    const { bundle } = buildBundle(makeInput());
    const parsed = parseBundle(bundle);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(verifyManifest(parsed.data)).toEqual({ ok: true });
  });

  it("handles empty evidence", () => {
    const { bundle, redactedCount } = buildBundle(
      makeInput({ rawEvidence: [], missingEvidence: [{ kind: "pod_spec", reason: "pod no longer exists" }] }),
    );
    expect(redactedCount).toBe(0);
    expect(bundle.manifest.entries).toEqual([]);
    expect(parseBundle(bundle).success).toBe(true);
  });
});
