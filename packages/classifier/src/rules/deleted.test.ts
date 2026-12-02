import type { EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { deletedRule } from "./deleted.js";

function item(id: string, kind: string, content: string) {
  return {
    id,
    kind,
    source: "pod/web-1",
    capturedAt: "2026-03-01T10:00:00Z",
    timing: "at_capture",
    content,
  };
}

// The rule reads only `trigger` and `evidence`, so a minimal bundle is enough.
function bundleOf(trigger: string, ...evidence: unknown[]): EvidenceBundle {
  return { trigger, evidence } as unknown as EvidenceBundle;
}

describe("deletedRule", () => {
  it("sets the verdict candidate and a cited claim when a deleted trigger has supporting text (10.1, 10.5)", () => {
    const e = item("E002", "events", 'pod "web-1" not found');
    const result = deletedRule(bundleOf("pod_deleted", e));
    expect(result.verdictCandidate).toBe(true);
    expect(result.claim).toMatchObject({
      id: "deleted",
      level: "confirmed",
      category: "DELETED",
    });
    expect(result.claim?.citations).toHaveLength(1);
    expect(result.claim?.citations[0]?.evidenceId).toBe("E002");
    expect(e.content).toContain(result.claim!.citations[0]!.quote);
  });

  it("sets the verdict candidate but no claim when a deleted trigger has no supporting text (10.1, 10.6)", () => {
    const result = deletedRule(
      bundleOf("pod_deleted", item("E001", "events", "Started container web")),
    );
    expect(result).toEqual({ verdictCandidate: true });
  });

  it("sets the verdict candidate with no evidence at all (10.1, 10.6)", () => {
    expect(deletedRule(bundleOf("pod_deleted"))).toEqual({ verdictCandidate: true });
  });

  it("ignores log items as supporting text (10.6)", () => {
    const result = deletedRule(
      bundleOf("pod_deleted", item("E003", "previous_logs", "the pod no longer exists")),
    );
    expect(result.claim).toBeUndefined();
    expect(result.verdictCandidate).toBe(true);
  });

  it("cites the item whose id sorts first when several support it", () => {
    const result = deletedRule(
      bundleOf(
        "pod_deleted",
        item("E009", "events", "pod was deleted"),
        item("E004", "events", "the pod no longer exists"),
      ),
    );
    expect(result.claim?.citations[0]?.evidenceId).toBe("E004");
  });

  it("does not set the verdict candidate for a non-deleted trigger (10.1)", () => {
    const result = deletedRule(bundleOf("restart_loop", item("E001", "events", "Started")));
    expect(result.verdictCandidate).toBe(false);
    expect(result.claim).toBeUndefined();
  });
});
