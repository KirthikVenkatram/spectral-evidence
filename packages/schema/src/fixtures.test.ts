import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseBundle, verifyManifest, type EvidenceBundle } from "./index.js";

const dir = fileURLToPath(new URL("../../../fixtures/", import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

function load(name: string): EvidenceBundle {
  const result = parseBundle(JSON.parse(readFileSync(`${dir}${name}.json`, "utf8")));
  if (!result.success) throw new Error(JSON.stringify(result.issues));
  return result.data;
}

const byKind = (b: EvidenceBundle, kind: string) => b.evidence.filter((e) => e.kind === kind);
const events = (b: EvidenceBundle) => byKind(b, "event").map((e) => JSON.parse(e.content) as Record<string, unknown>);

describe("fixtures", () => {
  it("contains exactly the three expected bundles", () => {
    expect(files.sort()).toEqual(["image-ghost.json", "oom-ghost.json", "probe-ghost.json"]);
  });

  it.each(files)("%s passes parseBundle and verifyManifest", (file) => {
    const parsed = parseBundle(JSON.parse(readFileSync(`${dir}${file}`, "utf8")));
    expect(parsed.success, JSON.stringify(parsed)).toBe(true);
    if (parsed.success) expect(verifyManifest(parsed.data)).toEqual({ ok: true });
  });

  it.each(files)("%s uses synthetic data and absolute event timestamps", (file) => {
    const text = readFileSync(`${dir}${file}`, "utf8");
    expect(text).toContain("5a1e0000-0000-4000-8000-");
    expect(text).not.toMatch(/\b\d+[smhd] ago\b/);
    const b = load(file.replace(".json", ""));
    for (const e of events(b)) {
      expect(e["firstTimestamp"]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect(e["lastTimestamp"]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    }
  });
});

describe("oom-ghost", () => {
  it("shows an OOMKilled termination with exit code 137", () => {
    const b = load("oom-ghost");
    expect(b.trigger).toBe("container_terminated");
    const status = JSON.parse(byKind(b, "container_status")[0]!.content);
    expect(status.lastState.terminated).toMatchObject({ exitCode: 137, reason: "OOMKilled" });
    expect(byKind(b, "previous_logs")[0]!.content).toBe("allocating\n");
  });
});

describe("probe-ghost", () => {
  const b = load("probe-ghost");

  it("shows a clean exit", () => {
    const status = JSON.parse(byKind(b, "container_status")[0]!.content);
    expect(status.lastState.terminated).toMatchObject({ exitCode: 0, reason: "Completed" });
  });

  it("logs kube-probe 404 requests for /nope before the shutdown lines", () => {
    const logs = byKind(b, "previous_logs")[0]!.content;
    const probes = logs.split("\n").filter((l) => l.includes('"GET /nope HTTP/1.1" 404') && l.includes("kube-probe"));
    expect(probes.length).toBeGreaterThanOrEqual(2);
    const lastProbe = logs.lastIndexOf('"GET /nope HTTP/1.1" 404');
    expect(lastProbe).toBeGreaterThan(-1);
    expect(logs.indexOf("signal 3 (SIGQUIT) received")).toBeGreaterThan(lastProbe);
  });

  it("states the probe cause only in events", () => {
    const logs = byKind(b, "previous_logs")[0]!.content;
    expect(logs).not.toMatch(/liveness|Unhealthy|Killing|probe failed/i);
    const reasons = events(b).map((e) => e["reason"]);
    expect(reasons).toContain("Unhealthy");
    expect(reasons).toContain("Killing");
    const unhealthy = events(b).find((e) => e["reason"] === "Unhealthy");
    expect(unhealthy?.["message"]).toContain("HTTP probe failed with statuscode: 404");
  });
});

describe("image-ghost", () => {
  it("records the never-started kinds as missing", () => {
    const b = load("image-ghost");
    expect(b.trigger).toBe("image_pull_failure");
    for (const kind of ["container_status", "previous_logs", "current_logs"]) {
      expect(byKind(b, kind)).toEqual([]);
      expect(b.missingEvidence.some((m) => m.kind === kind), kind).toBe(true);
    }
    expect(events(b).map((e) => e["reason"])).toContain("Failed");
  });
});
