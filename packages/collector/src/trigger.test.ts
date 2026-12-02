import { describe, expect, it } from "vitest";
import { selectTrigger, timingFor, type TriggerInput } from "./trigger.js";

const healthy: TriggerInput = {
  podExists: true,
  hasImagePullWaiting: false,
  hasLastStateTerminated: false,
  podPhaseFailed: false,
};

describe("selectTrigger", () => {
  it("returns pod_deleted when the pod does not exist", () => {
    expect(selectTrigger({ ...healthy, podExists: false })).toBe("pod_deleted");
  });

  it("returns image_pull_failure for image pull waiting", () => {
    expect(selectTrigger({ ...healthy, hasImagePullWaiting: true })).toBe("image_pull_failure");
  });

  it("returns container_terminated when a last state is terminated", () => {
    expect(selectTrigger({ ...healthy, hasLastStateTerminated: true })).toBe("container_terminated");
  });

  it("returns pod_failed when the phase is Failed", () => {
    expect(selectTrigger({ ...healthy, podPhaseFailed: true })).toBe("pod_failed");
  });

  it("returns null when no failure condition applies", () => {
    expect(selectTrigger(healthy)).toBeNull();
  });

  it("applies precedence when several conditions hold", () => {
    const all = { ...healthy, hasImagePullWaiting: true, hasLastStateTerminated: true, podPhaseFailed: true };
    expect(selectTrigger({ ...all, podExists: false })).toBe("pod_deleted");
    expect(selectTrigger(all)).toBe("image_pull_failure");
    expect(selectTrigger({ ...all, hasImagePullWaiting: false })).toBe("container_terminated");
  });
});

describe("timingFor", () => {
  it("maps termination observed to after_termination", () => {
    expect(timingFor(true)).toBe("after_termination");
  });

  it("maps no termination to unknown", () => {
    expect(timingFor(false)).toBe("unknown");
  });
});
