import type { EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { probeRule } from "./probe.js";

type Kind = "event" | "current_logs" | "previous_logs" | "pod_spec" | "container_status";

function item(id: string, kind: Kind, content: string) {
  return { id, kind, source: "src", capturedAt: "2026-10-31T23:12:10Z", timing: "unknown", content };
}

/** The rule reads only `bundle.evidence`, so the other bundle fields are left out. */
function bundleOf(...evidence: ReturnType<typeof item>[]): EvidenceBundle {
  return { evidence } as unknown as EvidenceBundle;
}

function event(id: string, reason: string, message: string, type = "Warning") {
  return item(
    id,
    "event",
    JSON.stringify({ type, reason, message, firstTimestamp: "2026-10-31T23:12:00Z", lastTimestamp: null, eventTime: null }),
  );
}

const unhealthy = (id: string) => event(id, "Unhealthy", "Liveness probe failed: HTTP probe failed with statuscode: 404");
const killing = (id: string) => event(id, "Killing", "Container app failed liveness probe, will be restarted", "Normal");

describe("probeRule", () => {
  describe("both events (6.1)", () => {
    it("is confirmed and cites the Unhealthy then the Killing event with verbatim quotes", () => {
      const result = probeRule(bundleOf(unhealthy("E001"), killing("E002")));
      expect(result).toMatchObject({ id: "probe", level: "confirmed", category: "PROBE" });
      expect(result?.citations).toEqual([
        { evidenceId: "E001", quote: "Liveness probe failed" },
        { evidenceId: "E002", quote: "liveness probe" },
      ]);
    });

    it("is confirmed regardless of evidence order", () => {
      const result = probeRule(bundleOf(killing("E002"), unhealthy("E001")));
      expect(result?.level).toBe("confirmed");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["E001", "E002"]);
    });

    it("cites the lexicographically first item when several support each event (4.6)", () => {
      const result = probeRule(bundleOf(unhealthy("E005"), killing("E004"), unhealthy("E003"), killing("E009")));
      expect(result?.level).toBe("confirmed");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["E003", "E004"]);
    });
  });

  describe("one event only (6.2, 6.3)", () => {
    it("is probable with only a liveness Unhealthy event", () => {
      const result = probeRule(bundleOf(unhealthy("E001")));
      expect(result?.level).toBe("probable");
      expect(result?.category).toBe("PROBE");
      expect(result?.citations).toEqual([{ evidenceId: "E001", quote: "Liveness probe failed" }]);
      expect(result?.text).toContain("kill is not proven");
    });

    it("is probable with only a Killing event naming a failed liveness probe", () => {
      const result = probeRule(bundleOf(killing("E001")));
      expect(result?.level).toBe("probable");
      expect(result?.citations).toEqual([{ evidenceId: "E001", quote: "liveness probe" }]);
      expect(result?.text).toContain("liveness failure itself is not proven");
    });

    it("matches the Killing mention case-insensitively and quotes the original casing", () => {
      const result = probeRule(bundleOf(event("E001", "Killing", "Container app FAILED Liveness Probe")));
      expect(result?.level).toBe("probable");
      expect(result?.citations[0]?.quote).toBe("Liveness Probe");
    });
  });

  describe("readiness Unhealthy ignored (6.5)", () => {
    it("returns undefined for a readiness-only Unhealthy event", () => {
      expect(probeRule(bundleOf(event("E001", "Unhealthy", "Readiness probe failed: connection refused")))).toBeUndefined();
    });

    it("does not count readiness as the second event when a Killing event exists", () => {
      const result = probeRule(
        bundleOf(event("E001", "Unhealthy", "Readiness probe failed: connection refused"), killing("E002")),
      );
      expect(result?.level).toBe("probable");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["E002"]);
    });

    it("ignores an Unhealthy event whose message does not start with the liveness prefix", () => {
      expect(probeRule(bundleOf(event("E001", "Unhealthy", "Startup probe failed; Liveness probe failed later")))).toBeUndefined();
    });

    it("ignores a liveness message under a reason other than Unhealthy", () => {
      expect(probeRule(bundleOf(event("E001", "Failed", "Liveness probe failed: x")))).toBeUndefined();
    });
  });

  describe("Killing without a liveness mention (6.7)", () => {
    it("ignores a Killing event with an unrelated message", () => {
      expect(probeRule(bundleOf(event("E001", "Killing", "Stopping container app", "Normal")))).toBeUndefined();
    });

    it("ignores a Killing event that mentions liveness probe without a failure", () => {
      expect(probeRule(bundleOf(event("E001", "Killing", "Liveness probe ok, container app stopping", "Normal")))).toBeUndefined();
    });

    it("ignores a failed readiness probe Killing event", () => {
      expect(probeRule(bundleOf(event("E001", "Killing", "Container app failed readiness probe", "Normal")))).toBeUndefined();
    });

    it("ignores a liveness-mentioning message under a non-Killing reason", () => {
      expect(probeRule(bundleOf(event("E001", "Started", "failed liveness probe", "Normal")))).toBeUndefined();
    });
  });

  describe("kube-probe 404 logs only (6.4, 6.6)", () => {
    const line = '10.244.0.1 - - "GET /healthz HTTP/1.1" 404 19 "-" "kube-probe/1.30"';

    it("is probable, never confirmed, and quotes the full line", () => {
      const result = probeRule(bundleOf(item("E001", "current_logs", `starting\n${line}\nmore`)));
      expect(result?.level).toBe("probable");
      expect(result?.category).toBe("PROBE");
      expect(result?.citations).toEqual([{ evidenceId: "E001", quote: line }]);
    });

    it("reads previous_logs too", () => {
      const result = probeRule(bundleOf(item("E001", "previous_logs", line)));
      expect(result?.level).toBe("probable");
      expect(result?.citations[0]?.evidenceId).toBe("E001");
    });

    it("strips a trailing carriage return from the quoted line", () => {
      const result = probeRule(bundleOf(item("E001", "current_logs", `${line}\r\nnext`)));
      expect(result?.citations[0]?.quote).toBe(line);
    });

    it("cites the lexicographically first log item", () => {
      const result = probeRule(
        bundleOf(item("E007", "current_logs", line), item("E002", "previous_logs", line)),
      );
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["E002"]);
    });

    it("requires kube-probe and a standalone 404 on the same line", () => {
      const logs = [
        '"GET /healthz" 404 "curl/8.0"',
        '"GET /healthz" 200 "kube-probe/1.30"',
        "kube-probe/1.30 status 4040",
        "kube-probe/1.30 status 1404",
        "kube-probe/1.30 from 10.0.404.5",
        "kube-probe/1.30\n404",
      ];
      for (const content of logs) {
        expect(probeRule(bundleOf(item("E001", "current_logs", content)))).toBeUndefined();
      }
    });

    it("ignores kube-probe 404 text in other evidence kinds", () => {
      expect(probeRule(bundleOf(item("E001", "pod_spec", line), item("E002", "container_status", line)))).toBeUndefined();
    });
  });

  describe("combined cases (6.1 to 6.4, 6.6)", () => {
    const logLine = "GET /healthz 404 kube-probe/1.30";
    const logs = item("E009", "current_logs", logLine);

    it("both events plus logs stay confirmed and cite only the events", () => {
      const result = probeRule(bundleOf(logs, unhealthy("E001"), killing("E002")));
      expect(result?.level).toBe("confirmed");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["E001", "E002"]);
    });

    it("one event plus logs is probable and cites the event, not the log", () => {
      const result = probeRule(bundleOf(logs, unhealthy("E005")));
      expect(result?.level).toBe("probable");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["E005"]);
    });

    it("prefers the Unhealthy event over the Killing event when only one level applies and both map to one", () => {
      const result = probeRule(bundleOf(killing("E001"), logs));
      expect(result?.citations).toEqual([{ evidenceId: "E001", quote: "liveness probe" }]);
    });

    it("readiness Unhealthy plus 404 logs falls through to the logs claim", () => {
      const result = probeRule(
        bundleOf(event("E001", "Unhealthy", "Readiness probe failed: 404"), logs),
      );
      expect(result?.level).toBe("probable");
      expect(result?.citations).toEqual([{ evidenceId: "E009", quote: logLine }]);
    });
  });

  describe("malformed content", () => {
    it("returns undefined for an empty bundle", () => {
      expect(probeRule(bundleOf())).toBeUndefined();
    });

    it("returns undefined when no evidence mentions probes", () => {
      expect(probeRule(bundleOf(item("E001", "current_logs", "all quiet"), item("E002", "pod_spec", "{}")))).toBeUndefined();
    });

    it("skips event items that are not valid JSON", () => {
      expect(probeRule(bundleOf(item("E001", "event", "Liveness probe failed")))).toBeUndefined();
    });

    it("skips event items missing required fields or with wrong types", () => {
      const contents = [
        "{}",
        "null",
        "[]",
        JSON.stringify({ type: "Warning", reason: "Unhealthy" }),
        JSON.stringify({ type: "Warning", reason: "Unhealthy", message: 42 }),
        JSON.stringify({ type: "Warning", reason: 1, message: "Liveness probe failed" }),
      ];
      for (const content of contents) {
        expect(probeRule(bundleOf(item("E001", "event", content)))).toBeUndefined();
      }
    });

    it("still uses a valid event when another event is malformed", () => {
      const result = probeRule(bundleOf(item("E001", "event", "not json"), unhealthy("E002")));
      expect(result?.level).toBe("probable");
      expect(result?.citations[0]?.evidenceId).toBe("E002");
    });

    it("handles empty log content", () => {
      expect(probeRule(bundleOf(item("E001", "current_logs", "")))).toBeUndefined();
    });
  });
});
