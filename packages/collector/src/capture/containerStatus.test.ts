import { describe, expect, it } from "vitest";
import type { V1Pod } from "../kubeClient.js";
import { captureContainerStatuses } from "./containerStatus.js";

const at = new Date("2026-10-31T23:12:10Z");

function pod(partial: Partial<V1Pod>): V1Pod {
  return { metadata: { name: "ghost" }, ...partial };
}

describe("captureContainerStatuses", () => {
  it("captures terminated lastState with absolute timestamps", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [{ name: "hog" }] },
        status: {
          containerStatuses: [
            {
              name: "hog",
              image: "x",
              imageID: "y",
              ready: false,
              restartCount: 3,
              state: { waiting: { reason: "CrashLoopBackOff", message: "back-off" } },
              lastState: {
                terminated: {
                  exitCode: 137,
                  reason: "OOMKilled",
                  startedAt: new Date("2026-10-31T23:11:02.000Z"),
                  finishedAt: new Date("2026-10-31T23:11:03.000Z"),
                },
              },
            },
          ],
        },
      }),
      false,
      at,
    );
    expect(result.missing).toEqual([]);
    expect(result.evidence).toHaveLength(1);
    const item = result.evidence[0]!;
    expect(item.kind).toBe("container_status");
    expect(item.timing).toBe("unknown");
    expect(item.capturedAt).toBe("2026-10-31T23:12:10Z");
    expect(item.source).toContain("hog");
    const c = JSON.parse(item.content);
    expect(c.restartCount).toBe(3);
    expect(c.state.waiting).toEqual({ reason: "CrashLoopBackOff", message: "back-off" });
    expect(c.lastState.terminated).toEqual({
      exitCode: 137,
      reason: "OOMKilled",
      startedAt: "2026-10-31T23:11:02Z",
      finishedAt: "2026-10-31T23:11:03Z",
    });
    expect(c.termination).toBeUndefined();
  });

  it("states no termination exists for never-started containers", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [{ name: "app" }] },
        status: {
          containerStatuses: [
            {
              name: "app",
              image: "x",
              imageID: "",
              ready: false,
              restartCount: 0,
              state: { waiting: { reason: "ImagePullBackOff", message: "pull failed" } },
            },
          ],
        },
      }),
      false,
      at,
    );
    const c = JSON.parse(result.evidence[0]!.content);
    expect(c.state.waiting.reason).toBe("ImagePullBackOff");
    expect(c.state.waiting.message).toBe("pull failed");
    expect(c.lastState).toBeNull();
    expect(c.termination).toMatch(/no termination exists/);
  });

  it("records missing evidence naming containers without a reported status", () => {
    const result = captureContainerStatuses(
      pod({ spec: { containers: [{ name: "side" }] }, status: {} }),
      false,
      at,
    );
    expect(result.evidence).toEqual([]);
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0]!.kind).toBe("container_status");
    expect(result.missing[0]!.reason).toContain("side");
    expect(result.missing[0]!.reason).toContain("no status was reported");
  });

  it("handles init containers the same way", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [], initContainers: [{ name: "init-a" }, { name: "init-b" }] },
        status: {
          initContainerStatuses: [
            {
              name: "init-a",
              image: "x",
              imageID: "y",
              ready: true,
              restartCount: 0,
              state: { terminated: { exitCode: 0, reason: "Completed" } },
            },
          ],
        },
      }),
      true,
      at,
    );
    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0]!.source).toContain("initContainerStatuses[init-a]");
    expect(result.missing[0]!.reason).toContain("init-b");
    expect(result.missing[0]!.reason).toContain("init container");
  });

  it("captures a currently terminated state and omits the no-termination note", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [{ name: "job" }] },
        status: {
          containerStatuses: [
            {
              name: "job",
              image: "x",
              imageID: "y",
              ready: false,
              restartCount: 0,
              state: {
                terminated: {
                  exitCode: 1,
                  reason: "Error",
                  startedAt: new Date("2026-10-31T23:10:00.000Z"),
                  finishedAt: new Date("2026-10-31T23:10:05.000Z"),
                },
              },
            },
          ],
        },
      }),
      false,
      at,
    );
    const c = JSON.parse(result.evidence[0]!.content);
    expect(c.state.terminated).toEqual({
      exitCode: 1,
      reason: "Error",
      startedAt: "2026-10-31T23:10:00Z",
      finishedAt: "2026-10-31T23:10:05Z",
    });
    expect(c.termination).toBeUndefined();
  });

  it("uses null for absent reason and invalid timestamps in terminated state", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [{ name: "odd" }] },
        status: {
          containerStatuses: [
            {
              name: "odd",
              image: "x",
              imageID: "y",
              ready: false,
              restartCount: 0,
              state: {
                terminated: { exitCode: 2, startedAt: new Date("not a date") },
              },
            },
          ],
        },
      }),
      false,
      at,
    );
    const c = JSON.parse(result.evidence[0]!.content);
    expect(c.state.terminated).toEqual({
      exitCode: 2,
      reason: null,
      startedAt: null,
      finishedAt: null,
    });
  });

  it("captures a running container and states no termination exists", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [{ name: "web" }] },
        status: {
          containerStatuses: [
            {
              name: "web",
              image: "x",
              imageID: "y",
              ready: true,
              restartCount: 0,
              state: { running: { startedAt: new Date("2026-10-31T23:00:00.000Z") } },
            },
          ],
        },
      }),
      false,
      at,
    );
    const c = JSON.parse(result.evidence[0]!.content);
    expect(c.state).toEqual({ running: { startedAt: "2026-10-31T23:00:00Z" } });
    expect(c.termination).toMatch(/no termination exists/);
  });

  it("captures reported containers and records missing ones in the same pod", () => {
    const result = captureContainerStatuses(
      pod({
        spec: { containers: [{ name: "a" }, { name: "b" }] },
        status: {
          containerStatuses: [
            { name: "a", image: "x", imageID: "y", ready: true, restartCount: 0, state: { running: {} } },
          ],
        },
      }),
      false,
      at,
    );
    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0]!.source).toContain("containerStatuses[a]");
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0]!.reason).toContain("container b");
  });
});
