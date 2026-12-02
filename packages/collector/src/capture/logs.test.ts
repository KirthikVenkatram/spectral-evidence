import { describe, expect, it } from "vitest";
import { KubeApiError } from "../kubeClient.js";
import { buildPod, mockKubeClient, NAMESPACE } from "../test-helpers.js";
import { captureLogs } from "./logs.js";

const MOCK_REASON = "the server rejected the log request (synthetic)";

function twoContainerPod() {
  const pod = buildPod({ scenario: "oom-ghost", name: "two-containers" });
  pod.spec!.containers.push({ name: "sidecar", image: "busybox:1.36" });
  return pod;
}

describe("captureLogs", () => {
  it("turns non-empty bodies into current_logs and previous_logs evidence", async () => {
    const client = mockKubeClient({
      getPodLog: (_ns, _pod, _c, opts) =>
        Promise.resolve(opts.previous ? "previous line" : "current line"),
    });
    const { evidence, missing } = await captureLogs(client, NAMESPACE, buildPod(), 100);
    expect(missing).toEqual([]);
    expect(evidence.map((e) => [e.kind, e.content])).toEqual([
      ["current_logs", "current line"],
      ["previous_logs", "previous line"],
    ]);
  });

  it("records distinct reasons for unavailable and empty logs", async () => {
    const client = mockKubeClient({
      getPodLog: (_ns, _pod, _c, opts) =>
        opts.previous
          ? Promise.reject(new KubeApiError(MOCK_REASON, 400))
          : Promise.resolve(""),
    });
    const { evidence, missing } = await captureLogs(client, NAMESPACE, buildPod(), 100);
    expect(evidence).toEqual([]);
    const empty = missing.find((m) => m.kind === "current_logs")!;
    const unavailable = missing.find((m) => m.kind === "previous_logs")!;
    expect(empty.reason).toBe("container hog produced no output");
    expect(unavailable.reason).toContain(MOCK_REASON);
    expect(unavailable.reason).not.toBe(empty.reason);
    expect(empty.reason).not.toContain(MOCK_REASON);
  });

  it("keeps capturing other containers when one fails", async () => {
    const client = mockKubeClient({
      getPodLog: (_ns, _pod, container) =>
        container === "hog"
          ? Promise.reject(new KubeApiError(MOCK_REASON, 500))
          : Promise.resolve("sidecar output"),
    });
    const { evidence, missing } = await captureLogs(client, NAMESPACE, twoContainerPod(), 100);
    expect(missing).toHaveLength(2);
    expect(missing.every((m) => m.reason.includes("hog") && m.reason.includes(MOCK_REASON))).toBe(true);
    expect(evidence.map((e) => e.kind).sort()).toEqual(["current_logs", "previous_logs"]);
    expect(evidence.every((e) => e.content === "sidecar output")).toBe(true);
    expect(evidence.every((e) => e.source.includes("container=sidecar"))).toBe(true);
  });
});
