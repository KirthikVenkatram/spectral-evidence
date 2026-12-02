import { SCHEMA_VERSION } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import * as collector from "./index.js";

describe("@spectral/collector scaffold", () => {
  it("resolves @spectral/schema", () => {
    expect(SCHEMA_VERSION).toBeDefined();
  });

  it("loads the public API barrel", () => {
    expect(collector).toBeTypeOf("object");
  });

  it("exports the main public API", () => {
    const names = [
      "redact",
      "redactJsonStrings",
      "REDACTION_RULES_VERSION",
      "selectTrigger",
      "timingFor",
      "buildBundle",
      "runCollection",
      "writeBundleFile",
      "parseCliArgs",
      "defaultOutputPath",
      "main",
      "CliUsageError",
      "createKubeClient",
      "ClusterUnreachableError",
      "ContextNotFoundError",
      "KubeApiError",
      "isPodNotFound",
      "captureContainerStatuses",
      "captureLogs",
      "captureEvents",
      "capturePodSpec",
      "captureRollout",
      "captureNodeCondition",
      "captureNeighborPods",
    ];
    for (const name of names) {
      expect(collector, name).toHaveProperty(name);
    }
  });

  it("does not export test helpers or arbitraries", () => {
    const keys = Object.keys(collector);
    expect(keys.filter((k) => /arbitrar|^make[A-Z]|^fake|Fake|Helper/.test(k))).toEqual([]);
  });
});
