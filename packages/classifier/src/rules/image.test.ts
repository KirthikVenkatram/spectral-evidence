import type { EvidenceBundle, EvidenceItem } from "@spectral/schema";
import { validateCitations } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { imageRule } from "./image.js";

function item(id: string, kind: EvidenceItem["kind"], content: unknown): EvidenceItem {
  return {
    id,
    kind,
    source: "test",
    capturedAt: "2026-10-31T23:12:20Z",
    timing: "before_termination",
    content: typeof content === "string" ? content : JSON.stringify(content, null, 2),
  } as EvidenceItem;
}

function bundle(evidence: EvidenceItem[]): EvidenceBundle {
  return {
    schemaVersion: "1.0.0",
    bundleId: "test",
    collectedAt: "2026-10-31T23:12:20Z",
    cluster: "kind-test",
    namespace: "haunted",
    pod: { name: "p", uid: "u", node: "n", labels: {}, ownerReferences: [] },
    trigger: "image_pull_failure",
    evidence,
    missingEvidence: [],
  } as unknown as EvidenceBundle;
}

const waitingStatus = (id: string, reason: string) =>
  item(id, "container_status", {
    name: "app",
    state: { waiting: { reason, message: "back-off pulling image" } },
    restartCount: 0,
  });

const pullEvent = (id: string, message: string, reason = "Failed") =>
  item(id, "event", { type: "Warning", reason, message, firstTimestamp: "2026-10-31T23:10:05Z" });

describe("imageRule", () => {
  it.each(["ErrImagePull", "ImagePullBackOff"])(
    "confirms from a %s waiting reason alone (7.1)",
    (reason) => {
      const b = bundle([waitingStatus("E001", reason)]);
      const result = imageRule(b);
      expect(result?.id).toBe("image");
      expect(result?.level).toBe("confirmed");
      expect(result?.category).toBe("IMAGE");
      expect(result?.citations).toEqual([{ evidenceId: "E001", quote: reason }]);
      expect(validateCitations(b, [{ id: "image", text: result!.text, level: result!.level, citations: result!.citations }])).toEqual({ ok: true });
    },
  );

  it("reads a waiting reason in lastState too", () => {
    const b = bundle([
      item("E001", "container_status", {
        name: "app",
        state: {},
        lastState: { waiting: { reason: "ImagePullBackOff" } },
      }),
    ]);
    expect(imageRule(b)?.citations).toEqual([{ evidenceId: "E001", quote: "ImagePullBackOff" }]);
  });

  it("confirms from a Failed to pull image event alone, quoting the message (7.2)", () => {
    const message = "Failed to pull image nginx:nope: not found";
    const b = bundle([pullEvent("E002", message)]);
    const result = imageRule(b);
    expect(result?.level).toBe("confirmed");
    expect(result?.citations).toEqual([{ evidenceId: "E002", quote: message }]);
  });

  it("falls back to the phrase when the message is JSON-escaped in raw content", () => {
    const b = bundle([pullEvent("E002", 'Failed to pull image "nginx:nope": not found')]);
    const result = imageRule(b);
    expect(result?.citations).toEqual([{ evidenceId: "E002", quote: "Failed to pull image" }]);
    expect(
      validateCitations(b, [{ id: "image", text: result!.text, level: result!.level, citations: result!.citations }]),
    ).toEqual({ ok: true });
  });

  it("cites one citation for each source when both apply (7.3)", () => {
    const message = "Failed to pull image nginx:nope: not found";
    const b = bundle([pullEvent("E002", message), waitingStatus("E001", "ErrImagePull")]);
    const result = imageRule(b);
    expect(result?.level).toBe("confirmed");
    expect(result?.citations).toEqual([
      { evidenceId: "E001", quote: "ErrImagePull" },
      { evidenceId: "E002", quote: message },
    ]);
  });

  it("produces no claim when neither applies (7.4)", () => {
    const b = bundle([
      item("E001", "container_status", {
        name: "app",
        state: { waiting: { reason: "CrashLoopBackOff" } },
      }),
      pullEvent("E002", "Back-off restarting failed container", "BackOff"),
      item("E003", "container_status", "not json"),
    ]);
    expect(imageRule(b)).toBeUndefined();
    expect(imageRule(bundle([]))).toBeUndefined();
  });

  it('ignores the Failed / "Error: ErrImagePull" event (7.5)', () => {
    const b = bundle([pullEvent("E001", "Error: ErrImagePull", "Failed")]);
    expect(imageRule(b)).toBeUndefined();
  });

  it("still confirms from the waiting reason when the Error: ErrImagePull event is also present", () => {
    const b = bundle([
      pullEvent("E002", "Error: ErrImagePull", "Failed"),
      waitingStatus("E001", "ErrImagePull"),
    ]);
    expect(imageRule(b)?.citations).toEqual([{ evidenceId: "E001", quote: "ErrImagePull" }]);
  });

  it("picks the lowest evidence id when several items qualify", () => {
    const b = bundle([waitingStatus("E009", "ErrImagePull"), waitingStatus("E003", "ErrImagePull")]);
    expect(imageRule(b)?.citations).toEqual([{ evidenceId: "E003", quote: "ErrImagePull" }]);
  });
});
