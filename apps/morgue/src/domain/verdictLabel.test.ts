// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Claim } from "@spectral/schema";
import { isTriggerOnly, verdictLabel } from "./verdictLabel.js";

const citing = { id: "oom", level: "confirmed", citations: [{ evidenceId: "E001", quote: "q" }] } as unknown as Claim;
const bare = { id: "deleted", level: "confirmed", citations: [] } as unknown as Claim;

describe("verdictLabel", () => {
  it("reads level and first citation for a citing claim", () => {
    expect(verdictLabel("OOM", [citing], "pod_oom")).toBe("confirmed · E001");
    expect(isTriggerOnly("OOM", [citing])).toBe(false);
  });

  it("names the trigger for a trigger-only verdict", () => {
    expect(verdictLabel("DELETED", [bare], "pod_deleted")).toBe("DELETED · from trigger pod_deleted");
    expect(isTriggerOnly("DELETED", [bare])).toBe(true);
  });

  it("says no claim supported when no claim exists", () => {
    expect(verdictLabel("UNKNOWN", [citing], "t")).toBe("no claim supported");
    expect(verdictLabel("OOM", [], "t")).toBe("no claim supported");
    expect(isTriggerOnly("OOM", [])).toBe(false);
    // DELETED with no claim is still trigger-only and labelled from the trigger.
    expect(isTriggerOnly("DELETED", [])).toBe(true);
    expect(verdictLabel("DELETED", [], "pod_deleted")).toBe("DELETED · from trigger pod_deleted");
  });
});
