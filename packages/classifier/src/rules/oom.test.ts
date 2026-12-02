import { describe, expect, it } from "vitest";
import { hashContent, validateCitations, type EvidenceBundle, type EvidenceItem } from "@spectral/schema";
import { oomRule } from "./oom.js";

function item(id: string, kind: EvidenceItem["kind"], content: string): EvidenceItem {
  return { id, kind, source: "src", capturedAt: "2026-10-31T23:12:10Z", timing: "unknown", content };
}

function bundle(evidence: EvidenceItem[]): EvidenceBundle {
  return {
    schemaVersion: "1.0.0",
    bundleId: "test-bundle",
    collectedAt: "2026-10-31T23:12:15Z",
    cluster: "kind-spectral",
    namespace: "haunted",
    pod: { name: "p", uid: "u", node: "n", labels: { run: "p" }, ownerReferences: [] },
    trigger: "container_terminated",
    missingEvidence: [],
    redaction: { rulesVersion: "0.0.0", redactedCount: 0 },
    evidence,
    manifest: {
      algorithm: "sha256",
      entries: evidence.map((e) => ({ evidenceId: e.id, sha256: hashContent(e.content) })),
    },
  } as EvidenceBundle;
}

type Terminated = { exitCode?: number; reason?: string };

function status(where: "state" | "lastState", terminated: Terminated): string {
  return JSON.stringify({ name: "app", restartCount: 1, [where]: { terminated } });
}

function cs(id: string, where: "state" | "lastState", terminated: Terminated): EvidenceItem {
  return item(id, "container_status", status(where, terminated));
}

describe("oom rule", () => {
  it("confirms OOMKilled in lastState", () => {
    const b = bundle([cs("container_status/a", "lastState", { exitCode: 137, reason: "OOMKilled" })]);
    const r = oomRule(b);
    expect(r).toMatchObject({
      id: "oom",
      level: "confirmed",
      category: "OOM",
      text: "container was terminated with reason OOMKilled",
    });
    expect(r?.citations).toEqual([{ evidenceId: "container_status/a", quote: "OOMKilled" }]);
    expect(validateCitations(b, [{ ...r!, id: "oom" }] as never)).toMatchObject({ ok: true });
  });

  it("confirms OOMKilled in state", () => {
    const r = oomRule(bundle([cs("a", "state", { exitCode: 137, reason: "OOMKilled" })]));
    expect(r?.level).toBe("confirmed");
    expect(r?.citations[0]?.evidenceId).toBe("a");
  });

  it("gives probable for bare 137 without a reason, saying SIGKILL and OOM not proven", () => {
    const b = bundle([cs("a", "lastState", { exitCode: 137 })]);
    const r = oomRule(b);
    expect(r?.level).toBe("probable");
    expect(r?.category).toBe("OOM");
    expect(r?.text).toContain("SIGKILL");
    expect(r?.text).toContain("OOM is not proven");
    const quote = r!.citations[0]!.quote;
    expect(b.evidence[0]!.content).toContain(quote);
    expect(quote).toContain("137");
  });

  it("gives probable for 137 with a non-OOM reason", () => {
    const r = oomRule(bundle([cs("a", "state", { exitCode: 137, reason: "Error" })]));
    expect(r?.level).toBe("probable");
    expect(r?.text).toContain("OOM is not proven");
  });

  it("confirms OOMKilled even when exit code is not 137", () => {
    const b = bundle([cs("a", "lastState", { exitCode: 1, reason: "OOMKilled" })]);
    const r = oomRule(b);
    expect(r?.level).toBe("confirmed");
    expect(r?.citations[0]?.quote).toBe("OOMKilled");
  });

  it("returns undefined for a non-OOM, non-137 termination", () => {
    expect(oomRule(bundle([cs("a", "lastState", { exitCode: 1, reason: "Error" })]))).toBeUndefined();
  });

  it("uses the highest level across items", () => {
    const r = oomRule(
      bundle([
        cs("a", "lastState", { exitCode: 137 }),
        cs("b", "lastState", { exitCode: 137, reason: "OOMKilled" }),
      ]),
    );
    expect(r?.level).toBe("confirmed");
    expect(r?.citations[0]?.evidenceId).toBe("b");
  });

  it("breaks ties by first id in code-unit order, regardless of item order", () => {
    const x = cs("container_status/b", "lastState", { exitCode: 137, reason: "OOMKilled" });
    const y = cs("container_status/B", "state", { exitCode: 137, reason: "OOMKilled" });
    const z = cs("container_status/c", "lastState", { exitCode: 137, reason: "OOMKilled" });
    for (const order of [[x, y, z], [z, y, x], [y, z, x]]) {
      const r = oomRule(bundle(order));
      expect(r?.citations).toHaveLength(1);
      expect(r?.citations[0]?.evidenceId).toBe("container_status/B");
    }
  });

  it("breaks ties among probable items by id", () => {
    const r = oomRule(bundle([cs("b", "state", { exitCode: 137 }), cs("a", "lastState", { exitCode: 137 })]));
    expect(r?.level).toBe("probable");
    expect(r?.citations[0]?.evidenceId).toBe("a");
  });

  it("skips malformed content and still uses valid items", () => {
    const r = oomRule(
      bundle([
        item("a", "container_status", "not json OOMKilled"),
        item("b", "container_status", JSON.stringify(["OOMKilled"])),
        item("c", "container_status", JSON.stringify({ state: { terminated: { reason: "OOMKilled" } } })),
        cs("d", "lastState", { exitCode: 137, reason: "OOMKilled" }),
      ]),
    );
    expect(r?.citations[0]?.evidenceId).toBe("d");
  });

  it("returns undefined when all content is malformed", () => {
    expect(oomRule(bundle([item("a", "container_status", "{OOMKilled")]))).toBeUndefined();
  });

  it("returns undefined with no container_status item", () => {
    expect(oomRule(bundle([]))).toBeUndefined();
    expect(oomRule(bundle([item("e", "event", status("lastState", { exitCode: 137, reason: "OOMKilled" }))]))).toBeUndefined();
  });

  it("does not mutate the bundle", () => {
    const b = bundle([cs("a", "lastState", { exitCode: 137, reason: "OOMKilled" })]);
    const before = JSON.stringify(b);
    oomRule(b);
    expect(JSON.stringify(b)).toBe(before);
  });
});
